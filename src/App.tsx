import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  auth,
  extractFirestoreErrorCode,
  formatSaveErrorMessage,
  getInMemoryDriveAccessToken,
  logOutFirebase,
  OperationType,
  signInWithGoogle,
  testConnection,
  type SaveOptions,
} from './lib/firebase';
import firebaseConfig from '../firebase-applet-config.json';
import {
  appendCloudAuditLog,
  buildDefaultUserProfile,
  clearDraft,
  cloudDeleteDoc,
  cloudPutDoc,
  deleteCloudSchool,
  deleteOfficialScheduleFile,
  fetchCloudBackupConfig,
  fetchCloudDocRaw,
  fetchCloudGlobalSettings,
  fetchCloudSnapshotForUser,
  fetchCloudUserProfile,
  fetchPublicDeveloperProfile,
  fetchPublicHeroSlides,
  fetchPublicSchools,
  loadCachedDeveloperProfile,
  loadCachedHeroSlides,
  loadCachedSchools,
  loadLocalSnapshot,
  mergeSettingsWithPublicDeveloper,
  resetLocalSnapshot,
  saveCachedDeveloperProfile,
  saveCachedHeroSlides,
  saveCachedSchools,
  saveCloudGlobalSettings,
  saveCloudSchool,
  saveDraft,
  saveLocalSnapshot,
  savePublicDeveloperProfile,
  savePublicHeroSlides,
  seedCloudMasterData,
  seedCloudWorkspaceForTeacher,
  setSchoolAdminRole,
  togglePublishOfficialScheduleFile,
  updateCloudUserProfile,
  updateUserSchoolAssignment,
  uploadAndSaveOfficialScheduleFile,
  upsertCloudUserProfile,
} from './services/dataAdapter';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingAuth } from './components/LandingAuth';
import { LayoutShell } from './components/LayoutShell';
import { DashboardView } from './components/DashboardView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ViewLoadingFallback } from './components/ViewLoadingFallback';

const ClassesStudentsView = lazy(() =>
  import('./components/ClassesStudentsView').then((m) => ({ default: m.ClassesStudentsView })),
);
const AttendanceView = lazy(() =>
  import('./components/AttendanceView').then((m) => ({ default: m.AttendanceView })),
);
const GradebookView = lazy(() =>
  import('./components/GradebookView').then((m) => ({ default: m.GradebookView })),
);
const JournalsView = lazy(() =>
  import('./components/JournalsView').then((m) => ({ default: m.JournalsView })),
);
const LetterheadSettingsView = lazy(() =>
  import('./components/LetterheadSettingsView').then((m) => ({ default: m.LetterheadSettingsView })),
);
const RapotView = lazy(() =>
  import('./components/RapotView').then((m) => ({ default: m.RapotView })),
);
const AdministrasiGuruHub = lazy(() =>
  import('./components/administrasi/AdministrasiGuruHub').then((m) => ({
    default: m.AdministrasiGuruHub,
  })),
);
const AdminView = lazy(() =>
  import('./components/AdminView').then((m) => ({ default: m.AdminView })),
);
const BkView = lazy(() =>
  import('./components/BkView').then((m) => ({ default: m.BkView })),
);
const CetakPusatView = lazy(() =>
  import('./components/CetakPusatView').then((m) => ({ default: m.CetakPusatView })),
);
const HybridSummaryView = lazy(() =>
  import('./components/HybridSummaryView').then((m) => ({ default: m.HybridSummaryView })),
);
const ResetDataView = lazy(() =>
  import('./components/ResetDataView').then((m) => ({ default: m.ResetDataView })),
);
import { ConfirmModal, ToastContainer, type ToastItem, type ToastType } from './components/Toast';
import { DEFAULT_CALC_CONFIG, mapExtractedToLegacyEvent } from './utils/calendarAnalyzerEngine';
import {
  deleteCalendarFileFromCloud,
  deleteFileFromIndexedDb,
} from './utils/calendarFileDb';
import { stripUndefinedForFirestore } from './utils/tpAtpPresets';
import {
  ALLOWED_LESSON_PLAN_KEYS,
  buildCompactLessonPlanIndex,
  diagnoseLessonPlanRulesFailure,
  sanitizeLessonPlanForFirestore,
} from './utils/rppModels';
import { appendCloudSyncLog } from './services/dataAdapter';
import { applyCloudProtaPromesToLocalCache } from './services/protaPromesCloudSync';
import type { ProtaPromesCloudRecord } from './types/edulog';
import {
  appendHybridActivityLog,
  deleteLocalDraftRecord,
  deleteSyncQueueItem,
  listLocalDrafts,
  listSyncQueueItems,
  migrateLegacyLocalStorageDrafts,
  saveLocalBackupRecord,
} from './services/localHybridDb';
import {
  flushHybridSyncQueue,
  recordConfirmedCloudWrite,
  recordFailedCloudWrite,
} from './services/syncEngine';
import {
  buildConsistentArchiveSnapshot,
  deleteLessonPlanFromDrive,
  saveLessonPlanToDrive,
  type ArchivePayload,
} from './services/googleDriveBackup';
import type { HybridModuleKey, SchoolBackupConfig } from './types/edulog';
import {
  ADMIN_EMAIL,
  createSafeId,
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_SCHOOL_ID,
  extractPublicDeveloperProfile,
  isSuperAdminUser,
  type AccountStatus,
  type AdminArchiveItem,
  type AppDataSnapshot,
  type AttendanceSheet,
  type BkCase,
  type CalendarAnalysisRecord,
  type LearningMaterial,
  type CurriculumPlan,
  type DocumentRevision,
  type DocumentTemplate,
  type EducationLevel,
  type EffectiveWeekPlan,
  type GlobalSettings,
  type HeroSlide,
  type LearningObjective,
  type LessonPlan,
  type MasterClass,
  type MasterStudent,
  type NavTab,
  type OfficialScheduleFile,
  type School,
  type SchoolCalendar,
  type SchoolClass,
  type Semester,
  type Student,
  type StudentGrade,
  type TeacherCalendarEvent,
  type TeachingJournal,
  type TeachingSchedule,
  type TpAtpMappingDoc,
  type UserProfile,
  type UserRole,
} from './types/edulog';
import { buildSeedTeacherData } from './data/seedData';
import {
  normalizeTpCode,
  resolveUnifiedTeacherTps,
  sortStudentsAlphabetically,
} from './utils/calculations';
import { checkTpUsage, resolveSchoolId } from './utils/adminCalc';

function EduLogApp() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('edulog_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [online, setOnline] = useState<boolean>(navigator.onLine);
  const [mode, setMode] = useState<'none' | 'demo' | 'cloud'>('none');
  const modeRef = useRef<'none' | 'demo' | 'cloud'>('none');
  const activeAuthLoadUidRef = useRef<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const [snapshot, setSnapshot] = useState<AppDataSnapshot>(() => {
    const local = loadLocalSnapshot();
    const cachedDev = loadCachedDeveloperProfile();
    return cachedDev
      ? { ...local, settings: mergeSettingsWithPublicDeveloper(local.settings, cachedDev) }
      : local;
  });
  const [heroSlides, setHeroSlides] = useState<HeroSlide[]>(() => loadCachedHeroSlides());
  const [publicSchools, setPublicSchools] = useState<School[]>(() => loadCachedSchools());
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [adminInitialSection, setAdminInitialSection] = useState<
    'teachers' | 'schools' | 'master' | 'settings' | 'logs' | 'storage'
  >('teachers');
  const [schoolBackupConfig, setSchoolBackupConfig] = useState<SchoolBackupConfig | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [activeSemester, setActiveSemesterState] = useState<Semester>('Genap');
  const [autoOpenJournal, setAutoOpenJournal] = useState(false);
  const [seedingCloud, setSeedingCloud] = useState(false);
  const gradeWriteQueuesRef = useRef<Map<string, Promise<void>>>(new Map());
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    danger?: boolean;
    onConfirm: () => void;
  }>({ open: false, title: '', description: '', onConfirm: () => {} });

  const notify = useCallback((type: ToastType, message: string) => {
    const id = createSafeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  // Theme sync
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('edulog_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Online/offline listeners
  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      notify('success', 'Koneksi kembali aktif.');
    };
    const onOffline = () => {
      setOnline(false);
      notify('warning', 'Anda sedang offline. Perubahan disimpan sebagai draf lokal.');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [notify]);

  // Hybrid IndexedDB migration & automatic Firebase queue flush on reconnect/interval
  useEffect(() => {
    if (!currentUser) return;
    const schoolId = resolveSchoolId(currentUser);
    void migrateLegacyLocalStorageDrafts({
      userId: currentUser.uid,
      schoolId,
    });
    if (mode === 'cloud' && online && currentUser.status === 'active') {
      void fetchCloudBackupConfig(schoolId)
        .then((cfg) => {
          if (cfg) setSchoolBackupConfig(cfg);
        })
        .catch(() => {
          // non-fatal
        });
    }
    if (mode !== 'cloud' || !online || currentUser.status !== 'active') return;

    const triggerFlush = () => {
      void flushHybridSyncQueue({
        schoolId,
        userId: currentUser.uid,
        userName: currentUser.fullName,
        includeDueFailures: true,
      }).then((res) => {
        if (res.synced > 0) {
          notify('success', `${res.synced} perubahan tertunda berhasil disinkronkan ke Firebase.`);
          if (modeRef.current === 'cloud' && online && currentUser.status === 'active') {
            void fetchCloudSnapshotForUser(currentUser)
              .then((freshSnap) => setSnapshot(freshSnap))
              .catch(() => {
                // non-fatal refresh error
              });
          }
        }
        if (res.conflicts > 0) {
          notify(
            'warning',
            `${res.conflicts} perubahan mengalami konflik versi. Admin dapat meninjaunya di Panel Admin → Simpan Data.`,
          );
        }
      });
    };

    triggerFlush();
    const timer = window.setInterval(triggerFlush, 45_000);
    return () => window.clearInterval(timer);
  }, [currentUser, mode, online, notify]);

  // Redirect legacy save_data route directly into Panel Admin → Simpan Data & Drive (Admin only)
  useEffect(() => {
    if (activeTab !== 'save_data' || !currentUser) return;
    if (currentUser.role === 'admin') {
      setAdminInitialSection('storage');
      setActiveTab('admin');
    } else {
      setActiveTab('storage_summary');
    }
  }, [activeTab, currentUser]);

  // Initial Firebase connection probe, public landing branding fetch & auth subscription
  useEffect(() => {
    testConnection();
    fetchPublicHeroSlides().then((slides) => {
      setHeroSlides(slides);
    });
    fetchPublicSchools().then((schools) => {
      if (schools.length > 0) setPublicSchools(schools);
    });
    fetchPublicDeveloperProfile().then(({ profile: pubDev }) => {
      if (pubDev) {
        setSnapshot((prev) => ({
          ...prev,
          settings: mergeSettingsWithPublicDeveloper(prev.settings, pubDev),
        }));
      }
    });
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser && modeRef.current !== 'demo') {
        if (activeAuthLoadUidRef.current === fbUser.uid) {
          setAuthReady(true);
          return;
        }
        activeAuthLoadUidRef.current = fbUser.uid;
        try {
          const profile = await fetchCloudUserProfile(fbUser.uid);
          if (profile) {
            setCurrentUser(profile);
            setMode('cloud');
            setNeedsOnboarding(false);
            if (profile.role === 'bk') setActiveTab('bk');
            if (profile.status === 'active') {
              const cloudSnap = await fetchCloudSnapshotForUser(profile);
              // Auto-seed default school record when Admin Pusat logs in and directory is empty
              if (
                isSuperAdminUser(profile) &&
                (!cloudSnap.schools || cloudSnap.schools.length === 0)
              ) {
                const now = new Date().toISOString();
                const defaultSchool: School = {
                  id: DEFAULT_SCHOOL_ID,
                  name: cloudSnap.settings.defaultSchoolName || 'SMP Negeri 3 Gangga',
                  educationLevel: profile.educationLevel || 'SMP',
                  status: 'active',
                  adminUid: profile.uid,
                  adminName: profile.fullName,
                  createdAt: now,
                  updatedAt: now,
                };
                try {
                  await saveCloudSchool(defaultSchool);
                  cloudSnap.schools = [defaultSchool];
                  setPublicSchools([defaultSchool]);
                  saveCachedSchools([defaultSchool]);
                } catch (err) {
                  console.warn('Gagal inisialisasi sekolah default:', err);
                }
              } else if (cloudSnap.schools && cloudSnap.schools.length > 0) {
                setPublicSchools(cloudSnap.schools);
                saveCachedSchools(cloudSnap.schools);
              }
              setSnapshot(cloudSnap);
              if (profile.email === ADMIN_EMAIL) {
                const { profile: pubDev, existsInCloud } = await fetchPublicDeveloperProfile();
                const settingsDev = extractPublicDeveloperProfile(cloudSnap.settings);
                if (!existsInCloud || !pubDev || settingsDev.updatedAt > pubDev.updatedAt) {
                  savePublicDeveloperProfile(settingsDev).catch(() => {
                    // non-fatal backfill; admin can also click Save manually
                  });
                }
              }
            }
          } else {
            const gs = await fetchCloudGlobalSettings();
            const { profile: pubDev } = await fetchPublicDeveloperProfile();
            setSnapshot((prev) => ({
              ...prev,
              settings: mergeSettingsWithPublicDeveloper(gs, pubDev),
            }));
            setNeedsOnboarding(true);
          }
        } catch (err) {
          console.error(err);
          notify('error', 'Gagal memuat profil cloud. Periksa koneksi internet Anda lalu muat ulang halaman.');
        } finally {
          activeAuthLoadUidRef.current = null;
        }
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Persist local snapshot in demo mode
  const updateLocal = useCallback((updater: (prev: AppDataSnapshot) => AppDataSnapshot) => {
    setSnapshot((prev) => {
      const next = updater(prev);
      saveLocalSnapshot(next);
      return next;
    });
  }, []);

  const addLocalAudit = useCallback(
    (actor: UserProfile, action: string, target: string, details: string) => {
      updateLocal((prev) => ({
        ...prev,
        auditLogs: [
          {
            id: createSafeId('log'),
            actorUid: actor.uid,
            actorName: actor.fullName,
            action,
            target,
            details,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ].slice(0, 100),
      }));
    },
    [updateLocal],
  );

  // Scoped data for active teacher (strict ownerId isolation!)
  const userClasses = useMemo(() => {
    if (!currentUser) return [];
    return snapshot.classes.filter((c) => c.ownerId === currentUser.uid);
  }, [snapshot.classes, currentUser]);

  useEffect(() => {
    if (userClasses.length === 0) {
      setSelectedClassId('');
    } else if (!userClasses.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(userClasses[0].id);
    }
  }, [userClasses, selectedClassId]);

  const activeClass = useMemo(
    () => userClasses.find((c) => c.id === selectedClassId) || null,
    [userClasses, selectedClassId],
  );

  useEffect(() => {
    if (!currentUser) return;
    try {
      const saved = localStorage.getItem(`edulog_admin_active_semester_${currentUser.uid}`);
      if (saved === 'Ganjil' || saved === 'Genap') {
        setActiveSemesterState(saved);
        return;
      }
    } catch {
      // ignore
    }
    const pubCal = (snapshot.schoolCalendars || []).find((c) => c.status === 'published');
    if (pubCal?.semester) {
      setActiveSemesterState(pubCal.semester);
    } else if (userClasses[0]?.semester) {
      setActiveSemesterState(userClasses[0].semester);
    }
  }, [currentUser?.uid]);

  const handleSemesterChange = useCallback(
    (sem: Semester) => {
      setActiveSemesterState(sem);
      if (currentUser) {
        try {
          localStorage.setItem(`edulog_admin_active_semester_${currentUser.uid}`, sem);
        } catch {
          // ignore
        }
      }
      const curClass = userClasses.find((c) => c.id === selectedClassId);
      if (curClass && curClass.semester !== sem) {
        const match = userClasses.find((c) => c.semester === sem);
        if (match) setSelectedClassId(match.id);
      }
    },
    [currentUser, userClasses, selectedClassId],
  );

  const classesById = useMemo(
    () => new Map(userClasses.map((c) => [c.id, c])),
    [userClasses],
  );

  const resolveTpSemester = useCallback(
    (tp: LearningObjective): Semester => {
      if (tp.semester === 'Ganjil' || tp.semester === 'Genap') return tp.semester;
      return classesById.get(tp.classId)?.semester || 'Genap';
    },
    [classesById],
  );

  const resolveGradeSemester = useCallback(
    (grade: StudentGrade): Semester => {
      if (grade.id.endsWith('_ganjil')) return 'Ganjil';
      if (grade.id.endsWith('_genap')) return 'Genap';
      return classesById.get(grade.classId)?.semester || 'Genap';
    },
    [classesById],
  );

  const resolveAttendanceSemester = useCallback(
    (sheet: AttendanceSheet): Semester => {
      if (sheet.id.endsWith('_ganjil')) return 'Ganjil';
      if (sheet.id.endsWith('_genap')) return 'Genap';
      return classesById.get(sheet.classId)?.semester || 'Genap';
    },
    [classesById],
  );

  const resolveJournalSemester = useCallback(
    (journal: TeachingJournal): Semester => {
      if (journal.id.endsWith('_ganjil')) return 'Ganjil';
      if (journal.id.endsWith('_genap')) return 'Genap';
      return classesById.get(journal.classId)?.semester || 'Genap';
    },
    [classesById],
  );

  const userStudents = useMemo(
    () => (currentUser ? snapshot.students.filter((s) => s.ownerId === currentUser.uid) : []),
    [snapshot.students, currentUser],
  );
  const classStudents = useMemo(
    () =>
      sortStudentsAlphabetically(
        userStudents.filter((s) => s.classId === selectedClassId),
      ),
    [userStudents, selectedClassId],
  );
  const userTps = useMemo(
    () => (currentUser ? snapshot.learningObjectives.filter((t) => t.ownerId === currentUser.uid) : []),
    [snapshot.learningObjectives, currentUser],
  );
  // Filter STRICTLY by activeSemester BEFORE unifying by code so Ganjil & Genap never collide or leak
  const classTps = useMemo(() => {
    const semesterTps = userTps.filter((t) => resolveTpSemester(t) === activeSemester);
    return resolveUnifiedTeacherTps(semesterTps, selectedClassId);
  }, [userTps, selectedClassId, activeSemester, resolveTpSemester]);
  const userAttendance = useMemo(
    () => (currentUser ? snapshot.attendance.filter((a) => a.ownerId === currentUser.uid) : []),
    [snapshot.attendance, currentUser],
  );
  // Filter STRICTLY by activeSemester so attendance records never leak across semesters
  const classAttendance = useMemo(
    () =>
      userAttendance.filter(
        (a) =>
          a.classId === selectedClassId &&
          resolveAttendanceSemester(a) === activeSemester,
      ),
    [userAttendance, selectedClassId, activeSemester, resolveAttendanceSemester],
  );
  // Filter STRICTLY by activeSemester so UH, STS, SAS, and formative grades never leak across semesters
  const classGrades = useMemo(
    () =>
      currentUser
        ? snapshot.grades.filter(
            (g) =>
              g.ownerId === currentUser.uid &&
              g.classId === selectedClassId &&
              resolveGradeSemester(g) === activeSemester,
          )
        : [],
    [snapshot.grades, currentUser, selectedClassId, activeSemester, resolveGradeSemester],
  );
  // Filter STRICTLY by activeSemester so teaching journals never leak across semesters
  const classJournals = useMemo(
    () =>
      currentUser
        ? snapshot.journals.filter(
            (j) =>
              j.ownerId === currentUser.uid &&
              j.classId === selectedClassId &&
              resolveJournalSemester(j) === activeSemester,
          )
        : [],
    [snapshot.journals, currentUser, selectedClassId, activeSemester, resolveJournalSemester],
  );
  const userGrades = useMemo(
    () => (currentUser ? snapshot.grades.filter((g) => g.ownerId === currentUser.uid) : []),
    [snapshot.grades, currentUser],
  );
  const userJournals = useMemo(
    () => (currentUser ? snapshot.journals.filter((j) => j.ownerId === currentUser.uid) : []),
    [snapshot.journals, currentUser],
  );
  const userSchoolId = useMemo(() => resolveSchoolId(currentUser), [currentUser]);
  const visibleCalendars = useMemo(
    () =>
      (snapshot.schoolCalendars || []).filter((c) => {
        const sameSchool = (c.schoolId || DEFAULT_SCHOOL_ID) === userSchoolId;
        if (!sameSchool) return false;
        return currentUser?.role === 'admin' ? true : c.status === 'published';
      }),
    [snapshot.schoolCalendars, currentUser, userSchoolId],
  );
  const visibleAnalyses = useMemo(
    () =>
      currentUser?.role === 'admin'
        ? (snapshot.calendarAnalyses || []).filter(
            (a) => (a.schoolId || DEFAULT_SCHOOL_ID) === userSchoolId,
          )
        : [],
    [snapshot.calendarAnalyses, currentUser, userSchoolId],
  );
  const userPersonalEvents = useMemo(
    () =>
      currentUser?.role === 'admin'
        ? (snapshot.teacherCalendarEvents || []).filter((e) => e.ownerId === currentUser.uid)
        : [],
    [snapshot.teacherCalendarEvents, currentUser],
  );
  const userEffectiveWeeks = useMemo(
    () =>
      currentUser
        ? (snapshot.effectiveWeeks || []).filter((p) => p.ownerId === currentUser.uid)
        : [],
    [snapshot.effectiveWeeks, currentUser],
  );
  const userCurriculumPlans = useMemo(
    () =>
      currentUser
        ? (snapshot.curriculumPlans || []).filter((p) => p.ownerId === currentUser.uid)
        : [],
    [snapshot.curriculumPlans, currentUser],
  );
  const userTpAtpMappings = useMemo(
    () =>
      currentUser
        ? (snapshot.tpAtpMappings || []).filter((m) => m.ownerId === currentUser.uid)
        : [],
    [snapshot.tpAtpMappings, currentUser],
  );
  const userMaterials = useMemo(
    () =>
      currentUser
        ? (snapshot.learningMaterials || [])
            .filter((m) => m.ownerId === currentUser.uid)
            .sort((a, b) => a.name.localeCompare(b.name, 'id'))
        : [],
    [snapshot.learningMaterials, currentUser],
  );
  const userLessonPlans = useMemo(
    () =>
      currentUser
        ? (snapshot.lessonPlans || []).filter((r) => r.ownerId === currentUser.uid)
        : [],
    [snapshot.lessonPlans, currentUser],
  );
  const visibleSchedules = useMemo(
    () =>
      currentUser
        ? (snapshot.teachingSchedules || []).filter((s) => {
            if (isSuperAdminUser(currentUser)) return true;
            const sameSchool = (s.schoolId || DEFAULT_SCHOOL_ID) === userSchoolId;
            if (!sameSchool) return false;
            return currentUser.role === 'admin' ? true : s.isOfficial && s.status === 'final';
          })
        : [],
    [snapshot.teachingSchedules, currentUser, userSchoolId],
  );
  const visibleOfficialScheduleFiles = useMemo(
    () =>
      currentUser
        ? (snapshot.officialScheduleFiles || []).filter((f) => {
            if (isSuperAdminUser(currentUser)) return true;
            const sameSchool = (f.schoolId || DEFAULT_SCHOOL_ID) === userSchoolId;
            if (!sameSchool) return false;
            return currentUser.role === 'admin' ? true : f.isPublished;
          })
        : [],
    [snapshot.officialScheduleFiles, currentUser, userSchoolId],
  );
  const visibleTemplates = useMemo(
    () =>
      currentUser
        ? (snapshot.documentTemplates || []).filter(
            (t) =>
              t.ownerId === currentUser.uid ||
              (t.isOfficial && t.schoolId === userSchoolId) ||
              currentUser.role === 'admin',
          )
        : [],
    [snapshot.documentTemplates, currentUser, userSchoolId],
  );
  const userArchives = useMemo(
    () =>
      currentUser
        ? (snapshot.adminArchives || []).filter(
            (a) => a.ownerId === currentUser.uid || currentUser.role === 'admin',
          )
        : [],
    [snapshot.adminArchives, currentUser],
  );
  const visibleRevisions = useMemo(
    () =>
      currentUser
        ? (snapshot.documentRevisions || []).filter(
            (r) =>
              r.ownerId === currentUser.uid ||
              (r.docType === 'kalender' && (r.schoolId || DEFAULT_SCHOOL_ID) === userSchoolId) ||
              (currentUser.role === 'admin' && (r.schoolId || DEFAULT_SCHOOL_ID) === userSchoolId),
          )
        : [],
    [snapshot.documentRevisions, currentUser, userSchoolId],
  );

  // Auth handlers
  const handleGoogleLogin = async () => {
    setAuthLoading(true);
    let fbUser: FirebaseUser;
    try {
      const cred = await signInWithGoogle();
      fbUser = cred.user;
      setFirebaseUser(fbUser);
    } catch (err: unknown) {
      console.error('Google Sign-In error:', err);
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      const host = window.location.hostname || 'domain ini';
      if (code === 'auth/unauthorized-domain') {
        notify(
          'error',
          `Domain "${host}" belum terdaftar di Firebase Authorized Domains. Tambahkan di Firebase Console → Authentication → Settings.`,
        );
      } else if (code === 'auth/popup-blocked') {
        notify('error', 'Popup login diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.');
      } else if (code === 'auth/popup-closed-by-user') {
        notify('warning', 'Jendela login Google ditutup sebelum proses selesai.');
      } else if (code === 'auth/cancelled-popup-request') {
        notify('warning', 'Permintaan login sebelumnya dibatalkan. Klik tombol Masuk lagi.');
      } else if (code === 'auth/operation-not-allowed') {
        notify('error', 'Metode login Google belum diaktifkan di Firebase Console.');
      } else if (code === 'auth/network-request-failed') {
        notify('error', 'Koneksi internet bermasalah saat menghubungi Google. Periksa jaringan Anda.');
      } else {
        notify(
          'error',
          `Login Google gagal${code ? ` (${code})` : ''}. Anda juga dapat mencoba Mode Demo di bawah.`,
        );
      }
      setAuthLoading(false);
      return;
    }

    activeAuthLoadUidRef.current = fbUser.uid;
    try {
      const profile = await fetchCloudUserProfile(fbUser.uid);
      if (profile) {
        setCurrentUser(profile);
        setMode('cloud');
        setNeedsOnboarding(false);
        setActiveTab(profile.role === 'bk' ? 'bk' : 'dashboard');
        if (profile.status === 'active') {
          const cloudSnap = await fetchCloudSnapshotForUser(profile);
          setSnapshot(cloudSnap);
          if (profile.email === ADMIN_EMAIL) {
            const { profile: pubDev, existsInCloud } = await fetchPublicDeveloperProfile();
            const settingsDev = extractPublicDeveloperProfile(cloudSnap.settings);
            if (!existsInCloud || !pubDev || settingsDev.updatedAt > pubDev.updatedAt) {
              savePublicDeveloperProfile(settingsDev).catch(() => {});
            }
          }
          await appendCloudAuditLog(profile, 'LOGIN', 'Google Auth', 'Berhasil masuk ke EduLog Pro.');
        }
        notify('success', `Selamat datang, ${profile.fullName}!`);
      } else {
        const gs = await fetchCloudGlobalSettings();
        const { profile: pubDev } = await fetchPublicDeveloperProfile();
        setSnapshot((prev) => ({
          ...prev,
          settings: mergeSettingsWithPublicDeveloper(gs, pubDev),
        }));
        setNeedsOnboarding(true);
      }
    } catch (err) {
      console.error('Profile fetch error after Google login:', err);
      notify(
        'error',
        'Berhasil login Google, tetapi gagal membaca data profil Firestore. Periksa koneksi atau aturan database.',
      );
    } finally {
      activeAuthLoadUidRef.current = null;
      setAuthLoading(false);
    }
  };

  const handleCompleteOnboarding = async (payload: {
    fullName: string;
    nip: string;
    schoolId: string;
    schoolName: string;
    educationLevel: EducationLevel;
    subject: string;
    role: 'guru' | 'bk';
  }) => {
    if (!firebaseUser || !firebaseUser.email) return;
    setAuthLoading(true);
    try {
      const gs = snapshot.settings || DEFAULT_GLOBAL_SETTINGS;
      const profile = buildDefaultUserProfile(
        firebaseUser.uid,
        firebaseUser.email,
        { ...payload, avatarUrl: firebaseUser.photoURL || '' },
        gs.registrationMode,
      );
      await upsertCloudUserProfile(profile);
      await appendCloudAuditLog(
        profile,
        'REGISTER',
        profile.email,
        `Pendaftaran ${profile.role === 'bk' ? 'Guru BK' : 'guru baru'} (${profile.status}).`,
      );
      setCurrentUser(profile);
      setMode('cloud');
      setNeedsOnboarding(false);
      setActiveTab(profile.role === 'bk' ? 'bk' : 'dashboard');
      if (profile.status === 'active') {
        const cloudSnap = await fetchCloudSnapshotForUser(profile);
        setSnapshot(cloudSnap);
        notify('success', 'Profil tersimpan dan akun Anda langsung aktif.');
      } else {
        notify('info', 'Pendaftaran berhasil! Akun menunggu persetujuan Admin.');
      }
    } catch (err) {
      console.error(err);
      notify('error', 'Gagal menyimpan profil ke cloud.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleEnterDemo = (uid: string) => {
    const localSnap = loadLocalSnapshot();
    const cachedDev = loadCachedDeveloperProfile();
    const mergedSnap = cachedDev
      ? { ...localSnap, settings: mergeSettingsWithPublicDeveloper(localSnap.settings, cachedDev) }
      : localSnap;
    const found = mergedSnap.users.find((u) => u.uid === uid) || mergedSnap.users[0];
    setSnapshot(mergedSnap);
    setCurrentUser(found);
    setMode('demo');
    setNeedsOnboarding(false);
    setActiveTab(found.role === 'bk' ? 'bk' : 'dashboard');
    notify('info', `Masuk sebagai ${found.fullName} (Mode Demo Lokal).`);
  };

  const handleDemoRegister = (payload: {
    fullName: string;
    nip: string;
    email: string;
    schoolId: string;
    schoolName: string;
    educationLevel: EducationLevel;
    subject: string;
    role: 'guru' | 'bk';
  }) => {
    const localSnap = loadLocalSnapshot();
    const newUid = createSafeId(payload.role === 'bk' ? 'bk' : 'guru');
    const profile = buildDefaultUserProfile(
      newUid,
      payload.email,
      payload,
      localSnap.settings.registrationMode,
    );
    const seedTeacher =
      profile.status === 'active' && profile.role === 'guru'
        ? buildSeedTeacherData(profile.uid, profile.fullName, profile.nip)
        : null;
    const nextSnap: AppDataSnapshot = {
      ...localSnap,
      users: [...localSnap.users, profile],
      classes: seedTeacher ? [...localSnap.classes, ...seedTeacher.classes] : localSnap.classes,
      students: seedTeacher ? [...localSnap.students, ...seedTeacher.students] : localSnap.students,
      learningObjectives: seedTeacher
        ? [...localSnap.learningObjectives, ...seedTeacher.learningObjectives]
        : localSnap.learningObjectives,
      attendance: seedTeacher ? [...localSnap.attendance, ...seedTeacher.attendance] : localSnap.attendance,
      grades: seedTeacher ? [...localSnap.grades, ...seedTeacher.grades] : localSnap.grades,
      journals: seedTeacher ? [...localSnap.journals, ...seedTeacher.journals] : localSnap.journals,
      auditLogs: [
        {
          id: createSafeId('log'),
          actorUid: profile.uid,
          actorName: profile.fullName,
          action: 'REGISTER',
          target: profile.email,
          details: `Registrasi akun ${profile.role === 'bk' ? 'Guru BK' : 'guru baru'} (${profile.status}).`,
          createdAt: new Date().toISOString(),
        },
        ...localSnap.auditLogs,
      ],
    };
    saveLocalSnapshot(nextSnap);
    setSnapshot(nextSnap);
    setCurrentUser(profile);
    setMode('demo');
    setActiveTab(profile.role === 'bk' ? 'bk' : 'dashboard');
    notify(
      profile.status === 'active' ? 'success' : 'info',
      profile.status === 'active'
        ? 'Akun demo berhasil dibuat dan langsung aktif!'
        : 'Akun terdaftar dengan status pending. Setujui via Demo Admin untuk mengaktifkan.',
    );
  };

  const handleSignOut = async () => {
    if (mode === 'cloud') {
      await logOutFirebase();
    }
    activeAuthLoadUidRef.current = null;
    setCurrentUser(null);
    setSchoolBackupConfig(null);
    setSelectedClassId('');
    setMode('none');
    setNeedsOnboarding(false);
    setActiveTab('dashboard');
  };

  // Seed Cloud Demo Data for current teacher
  const handleSeedCloud = async () => {
    if (!currentUser || mode !== 'cloud') return;
    setSeedingCloud(true);
    try {
      await seedCloudWorkspaceForTeacher(currentUser);
      const updated = await fetchCloudSnapshotForUser(currentUser);
      setSnapshot(updated);
      notify('success', 'Data contoh (10 siswa, 3 TP, nilai, absensi, 3 jurnal) dimuat ke cloud!');
    } catch (err) {
      console.error(err);
      notify('error', 'Gagal memuat data contoh ke Firestore.');
    } finally {
      setSeedingCloud(false);
    }
  };

  // CRUD Handlers (Cloud or Local Demo via unified adapter)
  const handleSaveClass = async (cls: SchoolClass, masterClassIdToPopulate?: string) => {
    const now = new Date().toISOString();
    const toPopulate: Student[] =
      masterClassIdToPopulate && currentUser
        ? (snapshot.masterStudents || [])
            .filter((ms) => ms.masterClassId === masterClassIdToPopulate && ms.active)
            .map((ms, idx) => ({
              id: createSafeId(`stu_m${idx}`),
              ownerId: currentUser.uid,
              classId: cls.id,
              masterStudentId: ms.id,
              nis: ms.nis,
              name: ms.name,
              gender: ms.gender,
              active: true,
              createdAt: now,
              updatedAt: now,
            }))
        : [];

    try {
      if (mode === 'cloud') {
        await cloudPutDoc('classes', cls);
        if (toPopulate.length > 0) {
          await Promise.all(toPopulate.map((s) => cloudPutDoc('students', s)));
        }
        setSnapshot((prev) => ({
          ...prev,
          classes: prev.classes.some((c) => c.id === cls.id)
            ? prev.classes.map((c) => (c.id === cls.id ? cls : c))
            : [...prev.classes, cls],
          students:
            toPopulate.length > 0
              ? sortStudentsAlphabetically([...prev.students, ...toPopulate])
              : prev.students,
        }));
      } else {
        updateLocal((prev) => ({
          ...prev,
          classes: prev.classes.some((c) => c.id === cls.id)
            ? prev.classes.map((c) => (c.id === cls.id ? cls : c))
            : [...prev.classes, cls],
          students:
            toPopulate.length > 0
              ? sortStudentsAlphabetically([...prev.students, ...toPopulate])
              : prev.students,
        }));
      }
      notify(
        'success',
        toPopulate.length > 0
          ? `Kelas ${cls.name} dibuat & ${toPopulate.length} siswa master otomatis dimuat sesuai alfabet.`
          : `Kelas ${cls.name} berhasil disimpan.`,
      );
    } catch (err) {
      console.error('Gagal menyimpan kelas:', err);
      notify('error', formatSaveErrorMessage(err, `Gagal menyimpan kelas ${cls.name}. Periksa koneksi internet Anda.`));
    }
  };

  const handleSyncMasterStudents = async (cls: SchoolClass, masterClassId: string) => {
    if (!currentUser) return;
    const existingInClass = snapshot.students.filter((s) => s.classId === cls.id);
    const existingMasterIds = new Set(
      existingInClass.map((s) => s.masterStudentId).filter(Boolean),
    );
    const existingNis = new Set(existingInClass.map((s) => s.nis.trim()));
    const now = new Date().toISOString();

    const missing: Student[] = (snapshot.masterStudents || [])
      .filter((ms) => ms.masterClassId === masterClassId && ms.active)
      .filter((ms) => !existingMasterIds.has(ms.id) && !existingNis.has(ms.nis.trim()))
      .map((ms, idx) => ({
        id: createSafeId(`stu_s${idx}`),
        ownerId: currentUser.uid,
        classId: cls.id,
        masterStudentId: ms.id,
        nis: ms.nis,
        name: ms.name,
        gender: ms.gender,
        active: true,
        createdAt: now,
        updatedAt: now,
      }));

    if (missing.length === 0) {
      notify('info', `Seluruh siswa master untuk Kelas ${cls.name} sudah tersinkronisasi.`);
      return;
    }

    if (mode === 'cloud') {
      await Promise.all(missing.map((s) => cloudPutDoc('students', s)));
      setSnapshot((prev) => ({
        ...prev,
        students: sortStudentsAlphabetically([...prev.students, ...missing]),
      }));
    } else {
      updateLocal((prev) => ({
        ...prev,
        students: sortStudentsAlphabetically([...prev.students, ...missing]),
      }));
    }
    notify('success', `${missing.length} siswa baru berhasil disinkronkan dan diurutkan A–Z.`);
  };

  const handleDeleteClass = (classId: string) => {
    const target = snapshot.classes.find((c) => c.id === classId);
    setConfirmState({
      open: true,
      title: `Hapus Kelas ${target?.name || ''}?`,
      description:
        'Seluruh siswa, nilai, absensi, dan jurnal pada kelas ini akan ikut dihapus. Bank TP tetap tersimpan untuk kelas lain yang Anda ampu.',
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, open: false }));
        if (mode === 'cloud') {
          await cloudDeleteDoc('classes', classId);
        }
        const apply = (prev: AppDataSnapshot): AppDataSnapshot => {
          const remainingOwnClasses = prev.classes.filter(
            (c) => c.id !== classId && (!currentUser || c.ownerId === currentUser.uid),
          );
          return {
            ...prev,
            classes: prev.classes.filter((c) => c.id !== classId),
            students: prev.students.filter((s) => s.classId !== classId),
            learningObjectives:
              remainingOwnClasses.length > 0
                ? prev.learningObjectives
                : prev.learningObjectives.filter((t) => t.classId !== classId),
            attendance: prev.attendance.filter((a) => a.classId !== classId),
            grades: prev.grades.filter((g) => g.classId !== classId),
            journals: prev.journals.filter((j) => j.classId !== classId),
          };
        };
        if (mode === 'cloud') setSnapshot(apply);
        else updateLocal(apply);
        notify('info', 'Kelas berhasil dihapus. Daftar TP Anda tetap terjaga.');
      },
    });
  };

  const handleDuplicateClass = async (source: SchoolClass) => {
    if (!currentUser) return;
    const now = new Date().toISOString();
    const newClassId = createSafeId('cls');
    const copyClass: SchoolClass = {
      ...source,
      id: newClassId,
      name: `${source.name} (Salinan)`,
      createdAt: now,
      updatedAt: now,
    };

    if (mode === 'cloud') {
      await cloudPutDoc('classes', copyClass);
      setSnapshot((prev) => ({
        ...prev,
        classes: [...prev.classes, copyClass],
      }));
    } else {
      updateLocal((prev) => ({
        ...prev,
        classes: [...prev.classes, copyClass],
      }));
    }
    setSelectedClassId(newClassId);
    notify('success', `Kelas ${copyClass.name} dibuat dan otomatis terhubung ke Bank TP Anda.`);
  };

  const handleCopyTpsFromClass = async (sourceClassId: string, targetClassId: string) => {
    const now = new Date().toISOString();
    const sourceTps = userTps.filter((t) => t.classId === sourceClassId);
    const copied: LearningObjective[] = sourceTps.map((t) => ({
      ...t,
      id: createSafeId('tp'),
      classId: targetClassId,
      createdAt: now,
      updatedAt: now,
    }));
    if (mode === 'cloud') {
      await Promise.all(copied.map((tp) => cloudPutDoc('learningObjectives', tp)));
      setSnapshot((prev) => ({
        ...prev,
        learningObjectives: [...prev.learningObjectives, ...copied],
      }));
    } else {
      updateLocal((prev) => ({
        ...prev,
        learningObjectives: [...prev.learningObjectives, ...copied],
      }));
    }
    notify('success', `${copied.length} Tujuan Pembelajaran disalin ke kelas aktif.`);
  };

  const handleSaveStudent = async (stu: Student) => {
    const mergeSorted = (list: Student[]) =>
      sortStudentsAlphabetically(
        list.some((s) => s.id === stu.id)
          ? list.map((s) => (s.id === stu.id ? stu : s))
          : [...list, stu],
      );
    const nextClassList = sortStudentsAlphabetically(
      snapshot.students
        .filter((s) => s.classId === stu.classId && s.id !== stu.id)
        .concat(stu),
    );
    const position = nextClassList.findIndex((s) => s.id === stu.id) + 1;

    try {
      if (mode === 'cloud') {
        await cloudPutDoc('students', stu);
        setSnapshot((prev) => ({ ...prev, students: mergeSorted(prev.students) }));
      } else {
        updateLocal((prev) => ({ ...prev, students: mergeSorted(prev.students) }));
      }
      notify(
        'success',
        `Data siswa ${stu.name} disimpan di urutan ke-${position} sesuai alfabet (A–Z).`,
      );
    } catch (err) {
      console.error('Gagal menyimpan siswa:', err);
      notify('error', formatSaveErrorMessage(err, `Gagal menyimpan data siswa ${stu.name}.`));
    }
  };

  const handleBulkImportStudents = async (newStudents: Student[]) => {
    if (mode === 'cloud') {
      await Promise.all(newStudents.map((s) => cloudPutDoc('students', s)));
      setSnapshot((prev) => ({
        ...prev,
        students: sortStudentsAlphabetically([...prev.students, ...newStudents]),
      }));
    } else {
      updateLocal((prev) => ({
        ...prev,
        students: sortStudentsAlphabetically([...prev.students, ...newStudents]),
      }));
    }
    notify('success', `${newStudents.length} siswa berhasil diimpor dan diurutkan A–Z.`);
  };

  const handleDeleteStudent = (studentId: string) => {
    setConfirmState({
      open: true,
      title: 'Hapus Siswa?',
      description: 'Siswa akan dihapus dari kelas beserta data nilainya.',
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, open: false }));
        if (mode === 'cloud') await cloudDeleteDoc('students', studentId);
        const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
          ...prev,
          students: prev.students.filter((s) => s.id !== studentId),
          grades: prev.grades.filter((g) => g.studentId !== studentId),
        });
        if (mode === 'cloud') setSnapshot(apply);
        else updateLocal(apply);
        notify('info', 'Siswa berhasil dihapus.');
      },
    });
  };

  const handleSaveAttendance = async (
    sheet: AttendanceSheet,
    options?: SaveOptions,
  ): Promise<boolean> => {
    try {
      if (mode === 'cloud') {
        await cloudPutDoc('attendance', sheet);
        setSnapshot((prev) => ({
          ...prev,
          attendance: prev.attendance.some((a) => a.id === sheet.id)
            ? prev.attendance.map((a) => (a.id === sheet.id ? sheet : a))
            : [...prev.attendance, sheet],
        }));
      } else {
        updateLocal((prev) => ({
          ...prev,
          attendance: prev.attendance.some((a) => a.id === sheet.id)
            ? prev.attendance.map((a) => (a.id === sheet.id ? sheet : a))
            : [...prev.attendance, sheet],
        }));
      }
      if (!options?.silent) {
        notify('success', `Kehadiran tanggal ${sheet.date} berhasil disimpan.`);
      }
      return true;
    } catch (err) {
      console.error('Gagal menyimpan kehadiran:', err);
      if (!options?.silent) {
        notify(
          'error',
          formatSaveErrorMessage(err, 'Gagal menyimpan kehadiran. Silakan coba lagi.'),
        );
      }
      return false;
    }
  };

  const handleSaveTp = async (
    tp: LearningObjective,
    previousCode?: string,
    options?: SaveOptions,
  ): Promise<boolean> => {
    try {
      const matchKey = normalizeTpCode(previousCode || tp.code);
      const targetSem = resolveTpSemester(tp);
      const syncedLegacyTps: LearningObjective[] = previousCode
        ? userTps
            .filter(
              (t) =>
                t.id !== tp.id &&
                normalizeTpCode(t.code) === matchKey &&
                resolveTpSemester(t) === targetSem,
            )
            .map((t) => ({
              ...t,
              code: tp.code,
              description: tp.description,
              weight: tp.weight,
              formativeColumns: tp.formativeColumns,
              summativeColumns: tp.summativeColumns,
              semester: targetSem,
              ...(tp.indicators !== undefined ? { indicators: tp.indicators } : {}),
              updatedAt: tp.updatedAt,
            }))
        : [];

      const allToSave = [tp, ...syncedLegacyTps];
      const savedById = new Map(allToSave.map((item) => [item.id, item]));

      const apply = (prev: AppDataSnapshot): AppDataSnapshot => {
        const updatedExisting = prev.learningObjectives.map((t) => savedById.get(t.id) ?? t);
        const existsPrimary = prev.learningObjectives.some((t) => t.id === tp.id);
        return {
          ...prev,
          learningObjectives: existsPrimary ? updatedExisting : [...updatedExisting, tp],
        };
      };

      if (mode === 'cloud') {
        await Promise.all(allToSave.map((item) => cloudPutDoc('learningObjectives', item)));
        setSnapshot(apply);
      } else {
        updateLocal(apply);
      }
      if (!options?.silent) {
        notify('success', `TP ${tp.code} disimpan dan otomatis berlaku untuk seluruh kelas Anda.`);
      }
      return true;
    } catch (err) {
      console.error('Gagal menyimpan TP:', err);
      if (!options?.silent) {
        notify('error', formatSaveErrorMessage(err, 'Gagal menyimpan TP. Silakan coba lagi.'));
      }
      return false;
    }
  };

  const handleDeleteTp = (tpId: string) => {
    const target = userTps.find((t) => t.id === tpId);
    const matchKey = target ? normalizeTpCode(target.code) : '';
    const targetSem = target ? resolveTpSemester(target) : activeSemester;
    const idsToDelete = target
      ? userTps
          .filter(
            (t) =>
              t.id === tpId ||
              (normalizeTpCode(t.code) === matchKey && resolveTpSemester(t) === targetSem),
          )
          .map((t) => t.id)
      : [tpId];
    const idSet = new Set(idsToDelete);

    const usage = checkTpUsage(
      idsToDelete,
      userGrades,
      userCurriculumPlans,
      userLessonPlans,
      userJournals,
    );
    if (usage.hasGrades) {
      notify(
        'warning',
        `TP ${target?.code || ''} tidak dapat dihapus karena sudah memiliki nilai pada ${usage.gradedStudentCount} data siswa. Edit deskripsi TP jika diperlukan agar nilai tetap terhubung.`,
      );
      return;
    }

    const linkedNotes: string[] = [];
    if (usage.atpCount > 0) linkedNotes.push(`${usage.atpCount} ATP`);
    if (usage.rppCount > 0) linkedNotes.push(`${usage.rppCount} RPP Modular`);
    if (usage.journalCount > 0) linkedNotes.push(`${usage.journalCount} Jurnal`);
    const linkedSuffix =
      linkedNotes.length > 0 ? ` TP ini juga dirujuk oleh ${linkedNotes.join(', ')}.` : '';

    setConfirmState({
      open: true,
      title: `Hapus Tujuan Pembelajaran ${target?.code || ''}?`,
      description: `TP ini akan dihapus dari seluruh kelas yang Anda ampu beserta kolom penilaiannya di rekap nilai akhir.${linkedSuffix}`,
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, open: false }));
        if (mode === 'cloud') {
          await Promise.all(idsToDelete.map((id) => cloudDeleteDoc('learningObjectives', id)));
        }
        const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
          ...prev,
          learningObjectives: prev.learningObjectives.filter((t) => !idSet.has(t.id)),
        });
        if (mode === 'cloud') setSnapshot(apply);
        else updateLocal(apply);
        notify('info', 'TP berhasil dihapus dari seluruh kelas.');
      },
    });
  };

  const handleSaveGrade = async (grade: StudentGrade) => {
    // Sanitize payload for Cloud Firestore: strip reserved /^__.*__$/ field names and undefined values
    const sanitizedTpScores: StudentGrade['tpScores'] = {};
    const rawTpScores = grade.tpScores || {};
    const legacyUh = rawTpScores['__sumatif_uh__']?.summative;
    for (const [key, entry] of Object.entries(rawTpScores)) {
      if (!entry || /^__.*__$/.test(key)) continue;
      const cleanFormative: Record<string, number | null> = {};
      const cleanSummative: Record<string, number | null> = {};
      for (const [col, val] of Object.entries(entry.formative || {})) {
        if (!/^__.*__$/.test(col)) {
          cleanFormative[col] =
            typeof val === 'number' && Number.isFinite(val) ? val : null;
        }
      }
      for (const [col, val] of Object.entries(entry.summative || {})) {
        if (!/^__.*__$/.test(col)) {
          cleanSummative[col] =
            typeof val === 'number' && Number.isFinite(val) ? val : null;
        }
      }
      sanitizedTpScores[key] = { formative: cleanFormative, summative: cleanSummative };
    }
    if (legacyUh) {
      const mergedSummative: Record<string, number | null> = {
        ...(sanitizedTpScores['sumatif_uh']?.summative || {}),
      };
      for (const [col, val] of Object.entries(legacyUh)) {
        if (!/^__.*__$/.test(col) && mergedSummative[col] === undefined) {
          mergedSummative[col] =
            typeof val === 'number' && Number.isFinite(val) ? val : null;
        }
      }
      sanitizedTpScores['sumatif_uh'] = { formative: {}, summative: mergedSummative };
    }

    const cleanGrade: StudentGrade = {
      id: grade.id,
      ownerId: grade.ownerId,
      classId: grade.classId,
      studentId: grade.studentId,
      tpScores: sanitizedTpScores,
      sts: typeof grade.sts === 'number' && Number.isFinite(grade.sts) ? grade.sts : null,
      sas: typeof grade.sas === 'number' && Number.isFinite(grade.sas) ? grade.sas : null,
      updatedAt: grade.updatedAt || new Date().toISOString(),
    };

    const mergeGrade = (prev: AppDataSnapshot): AppDataSnapshot => ({
      ...prev,
      grades: prev.grades.some((g) => g.id === cleanGrade.id)
        ? prev.grades.map((g) => (g.id === cleanGrade.id ? cleanGrade : g))
        : [...prev.grades, cleanGrade],
    });

    if (mode === 'cloud') {
      // Optimistic state update so switching tabs/pages immediately reflects the saved score
      setSnapshot(mergeGrade);
      const prevTask = gradeWriteQueuesRef.current.get(cleanGrade.id) ?? Promise.resolve();
      const nextTask = prevTask
        .catch(() => {})
        .then(() => cloudPutDoc('grades', cleanGrade))
        .catch((err) => {
          console.error('Failed to save grade:', err);
          let detail = 'Periksa koneksi internet Anda lalu coba lagi.';
          try {
            const rawMsg = err instanceof Error ? err.message : String(err);
            const parsed = JSON.parse(rawMsg);
            if (parsed?.error) detail = String(parsed.error);
          } catch {
            if (err instanceof Error && err.message) detail = err.message;
          }
          notify('error', `Gagal menyimpan nilai ke cloud: ${detail}`);
        });
      gradeWriteQueuesRef.current.set(cleanGrade.id, nextTask);
      await nextTask;
    } else {
      updateLocal(mergeGrade);
    }
  };

  const handleSaveJournal = async (journal: TeachingJournal) => {
    try {
      if (mode === 'cloud') {
        await cloudPutDoc('journals', journal);
        setSnapshot((prev) => ({
          ...prev,
          journals: prev.journals.some((j) => j.id === journal.id)
            ? prev.journals.map((j) => (j.id === journal.id ? journal : j))
            : [...prev.journals, journal],
        }));
      } else {
        updateLocal((prev) => ({
          ...prev,
          journals: prev.journals.some((j) => j.id === journal.id)
            ? prev.journals.map((j) => (j.id === journal.id ? journal : j))
            : [...prev.journals, journal],
        }));
      }
      notify('success', 'Jurnal mengajar & refleksi berhasil disimpan.');
    } catch (err) {
      console.error('Gagal menyimpan jurnal:', err);
      notify('error', formatSaveErrorMessage(err, 'Gagal menyimpan jurnal mengajar. Silakan coba lagi.'));
    }
  };

  const handleDeleteJournal = (id: string) => {
    setConfirmState({
      open: true,
      title: 'Hapus Jurnal Mengajar?',
      description: 'Tindakan ini tidak dapat dibatalkan.',
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, open: false }));
        if (mode === 'cloud') await cloudDeleteDoc('journals', id);
        const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
          ...prev,
          journals: prev.journals.filter((j) => j.id !== id),
        });
        if (mode === 'cloud') setSnapshot(apply);
        else updateLocal(apply);
        notify('info', 'Jurnal dihapus.');
      },
    });
  };

  const handleSaveProfile = async (
    patch: Partial<UserProfile>,
    options?: SaveOptions,
  ): Promise<boolean> => {
    if (!currentUser) return false;
    try {
      const updated: UserProfile = { ...currentUser, ...patch, updatedAt: new Date().toISOString() };
      if (mode === 'cloud') {
        await updateCloudUserProfile(currentUser.uid, patch);
        setSnapshot((prev) => ({
          ...prev,
          users: prev.users.map((u) => (u.uid === updated.uid ? updated : u)),
        }));
      } else {
        updateLocal((prev) => ({
          ...prev,
          users: prev.users.map((u) => (u.uid === updated.uid ? updated : u)),
        }));
      }
      setCurrentUser(updated);
      if (!options?.silent) {
        notify('success', 'Pengaturan kop surat & profil berhasil disimpan.');
      }
      return true;
    } catch (err) {
      console.error('Gagal menyimpan profil:', err);
      if (!options?.silent) {
        notify(
          'error',
          formatSaveErrorMessage(err, 'Gagal menyimpan pengaturan kop surat & profil.'),
        );
      }
      return false;
    }
  };

  // Admin actions
  const handleUpdateTeacherStatus = async (uid: string, status: AccountStatus) => {
    if (mode === 'cloud') {
      await updateCloudUserProfile(uid, { status });
      setSnapshot((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.uid === uid ? { ...u, status } : u)),
      }));
      if (currentUser) await appendCloudAuditLog(currentUser, 'UPDATE_STATUS', uid, `Status diubah menjadi ${status}`);
    } else {
      updateLocal((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.uid === uid ? { ...u, status } : u)),
      }));
      if (currentUser) addLocalAudit(currentUser, 'UPDATE_STATUS', uid, `Status guru diubah menjadi ${status}.`);
    }
    notify('success', `Status akun guru berhasil diubah menjadi ${status}.`);
  };

  const handleUpdateTeacherRole = async (uid: string, role: UserRole) => {
    if (mode === 'cloud') {
      await updateCloudUserProfile(uid, { role });
      setSnapshot((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.uid === uid ? { ...u, role } : u)),
      }));
    } else {
      updateLocal((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.uid === uid ? { ...u, role } : u)),
      }));
      if (currentUser) addLocalAudit(currentUser, 'UPDATE_ROLE', uid, `Role diubah menjadi ${role}.`);
    }
    notify('success', `Role akun berhasil diperbarui ke ${role}.`);
  };

  const handleDeleteTeacher = (target: UserProfile) => {
    if (!currentUser || currentUser.role !== 'admin') return;
    if (
      target.uid === currentUser.uid ||
      target.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
    ) {
      notify('warning', 'Akun Admin utama atau akun yang sedang login tidak dapat dihapus.');
      return;
    }
    setConfirmState({
      open: true,
      title: 'Hapus Akun Guru / BK',
      description: `Hapus akun "${target.fullName}" (${target.email}) dari daftar Manajemen Guru & BK? Profil pengguna ini akan dihapus dari database. Jika pengguna login ulang di kemudian hari, ia harus menunggu persetujuan Admin kembali.`,
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, open: false }));
        try {
          if (mode === 'cloud') {
            await cloudDeleteDoc('users', target.uid);
            setSnapshot((prev) => ({
              ...prev,
              users: prev.users.filter((u) => u.uid !== target.uid),
            }));
            await appendCloudAuditLog(
              currentUser,
              'DELETE_USER',
              target.uid,
              `Menghapus akun ${target.fullName} (${target.email}).`,
            );
          } else {
            updateLocal((prev) => ({
              ...prev,
              users: prev.users.filter((u) => u.uid !== target.uid),
            }));
            addLocalAudit(
              currentUser,
              'DELETE_USER',
              target.uid,
              `Menghapus akun ${target.fullName} (${target.email}).`,
            );
          }
          notify('success', `Akun "${target.fullName}" berhasil dihapus.`);
        } catch (err) {
          notify(
            'error',
            formatSaveErrorMessage(err, `Gagal menghapus akun "${target.fullName}".`),
          );
        }
      },
    });
  };

  const handleResetTeacherData = async (): Promise<{
    ok: boolean;
    deletedCount: number;
    message: string;
  }> => {
    if (!currentUser) {
      return { ok: false, deletedCount: 0, message: 'Sesi pengguna tidak aktif.' };
    }
    const uid = currentUser.uid;
    let deletedCount = 0;
    const failedCollections: string[] = [];

    const deleteCollectionDocs = async (collectionName: string, ids: string[]) => {
      const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
      for (const id of uniqueIds) {
        try {
          await cloudDeleteDoc(collectionName, id);
          deletedCount += 1;
        } catch (err) {
          console.error(`Gagal menghapus ${collectionName}/${id}:`, err);
          if (!failedCollections.includes(collectionName)) {
            failedCollections.push(collectionName);
          }
        }
      }
    };

    if (mode === 'cloud') {
      // Delete children/dependent collections first, then parent classes
      const ownedAttendance = snapshot.attendance.filter((x) => x.ownerId === uid).map((x) => x.id);
      const ownedGrades = snapshot.grades.filter((x) => x.ownerId === uid).map((x) => x.id);
      const ownedJournals = snapshot.journals.filter((x) => x.ownerId === uid).map((x) => x.id);
      const ownedTps = snapshot.learningObjectives.filter((x) => x.ownerId === uid).map((x) => x.id);
      const ownedStudents = snapshot.students.filter((x) => x.ownerId === uid).map((x) => x.id);
      const ownedMaterials = (snapshot.learningMaterials || []).filter((x) => x.ownerId === uid).map((x) => x.id);
      const ownedEvents = (snapshot.teacherCalendarEvents || []).filter((x) => x.ownerId === uid).map((x) => x.id);
      const ownedWeeks = (snapshot.effectiveWeeks || []).filter((x) => x.ownerId === uid).map((x) => x.id);
      const ownedCurriculum = (snapshot.curriculumPlans || []).filter((x) => x.ownerId === uid).map((x) => x.id);
      const ownedMappings = (snapshot.tpAtpMappings || []).filter((x) => x.ownerId === uid).map((x) => x.id);
      const ownedLessonPlans = (snapshot.lessonPlans || []).filter((x) => x.ownerId === uid).map((x) => x.id);
      const ownedSchedules = (snapshot.teachingSchedules || [])
        .filter((x) => x.ownerId === uid && !x.isOfficial)
        .map((x) => x.id);
      const ownedTemplates = (snapshot.documentTemplates || [])
        .filter((x) => x.ownerId === uid && !x.isOfficial)
        .map((x) => x.id);
      const ownedArchives = (snapshot.adminArchives || []).filter((x) => x.ownerId === uid).map((x) => x.id);
      const ownedClasses = snapshot.classes.filter((x) => x.ownerId === uid).map((x) => x.id);

      await deleteCollectionDocs('attendance', ownedAttendance);
      await deleteCollectionDocs('grades', ownedGrades);
      await deleteCollectionDocs('journals', ownedJournals);
      await deleteCollectionDocs('learningObjectives', ownedTps);
      await deleteCollectionDocs('students', ownedStudents);
      await deleteCollectionDocs('learningMaterials', ownedMaterials);
      await deleteCollectionDocs('teacherCalendarEvents', ownedEvents);
      await deleteCollectionDocs('effectiveWeeks', ownedWeeks);
      await deleteCollectionDocs('curriculumPlans', ownedCurriculum);
      await deleteCollectionDocs('tpAtpMappings', ownedMappings);
      await deleteCollectionDocs('lessonPlans', ownedLessonPlans);
      await deleteCollectionDocs('teachingSchedules', ownedSchedules);
      await deleteCollectionDocs('documentTemplates', ownedTemplates);
      await deleteCollectionDocs('adminArchives', ownedArchives);
      await deleteCollectionDocs('classes', ownedClasses);

      setSnapshot((prev) => ({
        ...prev,
        classes: prev.classes.filter((x) => x.ownerId !== uid),
        students: prev.students.filter((x) => x.ownerId !== uid),
        attendance: prev.attendance.filter((x) => x.ownerId !== uid),
        grades: prev.grades.filter((x) => x.ownerId !== uid),
        journals: prev.journals.filter((x) => x.ownerId !== uid),
        learningObjectives: prev.learningObjectives.filter((x) => x.ownerId !== uid),
        learningMaterials: (prev.learningMaterials || []).filter((x) => x.ownerId !== uid),
        teacherCalendarEvents: (prev.teacherCalendarEvents || []).filter((x) => x.ownerId !== uid),
        effectiveWeeks: (prev.effectiveWeeks || []).filter((x) => x.ownerId !== uid),
        curriculumPlans: (prev.curriculumPlans || []).filter((x) => x.ownerId !== uid),
        tpAtpMappings: (prev.tpAtpMappings || []).filter((x) => x.ownerId !== uid),
        lessonPlans: (prev.lessonPlans || []).filter((x) => x.ownerId !== uid),
        teachingSchedules: (prev.teachingSchedules || []).filter(
          (x) => x.ownerId !== uid || x.isOfficial,
        ),
        documentTemplates: (prev.documentTemplates || []).filter(
          (x) => x.ownerId !== uid || x.isOfficial,
        ),
        adminArchives: (prev.adminArchives || []).filter((x) => x.ownerId !== uid),
      }));

      try {
        await appendCloudAuditLog(
          currentUser,
          'RESET_TEACHER_DATA',
          uid,
          `Mereset ${deletedCount} data pembelajaran milik ${currentUser.fullName}.`,
        );
      } catch (err) {
        console.warn('Gagal mencatat audit log reset data:', err);
      }
    } else {
      const countOwned = (arr?: { ownerId?: string }[]) =>
        (arr || []).filter((x) => x.ownerId === uid).length;
      deletedCount +=
        countOwned(snapshot.classes) +
        countOwned(snapshot.students) +
        countOwned(snapshot.attendance) +
        countOwned(snapshot.grades) +
        countOwned(snapshot.journals) +
        countOwned(snapshot.learningObjectives) +
        countOwned(snapshot.learningMaterials) +
        countOwned(snapshot.teacherCalendarEvents) +
        countOwned(snapshot.effectiveWeeks) +
        countOwned(snapshot.curriculumPlans) +
        countOwned(snapshot.tpAtpMappings) +
        countOwned(snapshot.lessonPlans) +
        (snapshot.teachingSchedules || []).filter((x) => x.ownerId === uid && !x.isOfficial).length +
        (snapshot.documentTemplates || []).filter((x) => x.ownerId === uid && !x.isOfficial).length +
        countOwned(snapshot.adminArchives);

      updateLocal((prev) => ({
        ...prev,
        classes: prev.classes.filter((x) => x.ownerId !== uid),
        students: prev.students.filter((x) => x.ownerId !== uid),
        attendance: prev.attendance.filter((x) => x.ownerId !== uid),
        grades: prev.grades.filter((x) => x.ownerId !== uid),
        journals: prev.journals.filter((x) => x.ownerId !== uid),
        learningObjectives: prev.learningObjectives.filter((x) => x.ownerId !== uid),
        learningMaterials: (prev.learningMaterials || []).filter((x) => x.ownerId !== uid),
        teacherCalendarEvents: (prev.teacherCalendarEvents || []).filter((x) => x.ownerId !== uid),
        effectiveWeeks: (prev.effectiveWeeks || []).filter((x) => x.ownerId !== uid),
        curriculumPlans: (prev.curriculumPlans || []).filter((x) => x.ownerId !== uid),
        tpAtpMappings: (prev.tpAtpMappings || []).filter((x) => x.ownerId !== uid),
        lessonPlans: (prev.lessonPlans || []).filter((x) => x.ownerId !== uid),
        teachingSchedules: (prev.teachingSchedules || []).filter(
          (x) => x.ownerId !== uid || x.isOfficial,
        ),
        documentTemplates: (prev.documentTemplates || []).filter(
          (x) => x.ownerId !== uid || x.isOfficial,
        ),
        adminArchives: (prev.adminArchives || []).filter((x) => x.ownerId !== uid),
      }));
      addLocalAudit(
        currentUser,
        'RESET_TEACHER_DATA',
        uid,
        `Mereset ${deletedCount} data lokal milik ${currentUser.fullName}.`,
      );
    }

    // Also clear local IndexedDB drafts and pending sync queue owned by this user
    try {
      const drafts = await listLocalDrafts(userSchoolId);
      for (const d of drafts) {
        if (d.userId === uid) {
          await deleteLocalDraftRecord(d.draftKey);
        }
      }
      const queue = await listSyncQueueItems(userSchoolId);
      for (const q of queue) {
        if (q.userId === uid) {
          await deleteSyncQueueItem(q.operationId);
        }
      }
    } catch (err) {
      console.warn('Gagal membersihkan cache file IndexedDB:', err);
    }

    // Clear per-user draft keys in localStorage while preserving theme
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || k === 'edulog_theme') continue;
        if (k.startsWith('edulog_draft_') || k.includes(uid) || k.startsWith('rpp_draft_')) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        localStorage.removeItem(k);
      }
    } catch {
      // ignore localStorage errors
    }

    setSelectedClassId('');

    if (failedCollections.length > 0) {
      const msg = `${deletedCount} data berhasil dihapus, namun beberapa data di (${failedCollections.join(', ')}) gagal dihapus. Periksa koneksi lalu coba lagi.`;
      notify('warning', msg);
      return { ok: false, deletedCount, message: msg };
    }

    const okMsg =
      deletedCount > 0
        ? `Seluruh ${deletedCount} data pembelajaran Anda dan draf perangkat berhasil dihapus. Aplikasi siap digunakan kembali seperti baru.`
        : 'Tidak ada data tersisa untuk dihapus. Draf lokal perangkat sudah dibersihkan.';
    notify('success', okMsg);
    return { ok: true, deletedCount, message: okMsg };
  };

  const handleUpdateBkAssignedClasses = async (uid: string, classNames: string[]) => {
    const cleaned = Array.from(
      new Map(
        classNames
          .map((n) => n.trim())
          .filter(Boolean)
          .map((n) => [n.toLowerCase(), n]),
      ).values(),
    ).slice(0, 50);

    if (mode === 'cloud') {
      await updateCloudUserProfile(uid, { assignedClassNames: cleaned });
      setSnapshot((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.uid === uid ? { ...u, assignedClassNames: cleaned } : u,
        ),
      }));
      if (currentUser) {
        await appendCloudAuditLog(
          currentUser,
          'UPDATE_BK_CLASSES',
          uid,
          cleaned.length > 0
            ? `Kelas binaan BK: ${cleaned.join(', ')}`
            : 'Kelas binaan BK dikosongkan (semua kelas).',
        );
      }
    } else {
      updateLocal((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.uid === uid ? { ...u, assignedClassNames: cleaned } : u,
        ),
      }));
      if (currentUser) {
        addLocalAudit(
          currentUser,
          'UPDATE_BK_CLASSES',
          uid,
          cleaned.length > 0
            ? `Kelas binaan BK: ${cleaned.join(', ')}.`
            : 'Kelas binaan BK dikosongkan (semua kelas).',
        );
      }
    }
    if (currentUser && currentUser.uid === uid) {
      setCurrentUser({
        ...currentUser,
        assignedClassNames: cleaned,
        updatedAt: new Date().toISOString(),
      });
    }
    notify(
      'success',
      cleaned.length > 0
        ? `Kelas binaan BK disimpan (${cleaned.join(', ')}).`
        : 'Pilihan kelas binaan dikosongkan. Menampilkan seluruh kelas.',
    );
  };

  const handleSaveGlobalSettings = async (settings: GlobalSettings) => {
    const updatedSettings: GlobalSettings = {
      ...settings,
      updatedAt: new Date().toISOString(),
    };
    const publicDev = extractPublicDeveloperProfile(updatedSettings);
    if (mode === 'cloud') {
      try {
        await saveCloudGlobalSettings(updatedSettings);
      } catch (err) {
        console.error('Failed to save global settings:', err);
        notify('error', 'Gagal menyimpan pengaturan ke cloud. Pastikan Anda login sebagai Admin & aturan database terbaru aktif.');
        return;
      }
      if (currentUser) {
        await appendCloudAuditLog(
          currentUser,
          'UPDATE_SETTINGS',
          'Global',
          `Mode registrasi: ${updatedSettings.registrationMode}`,
        );
      }
      setSnapshot((prev) => ({ ...prev, settings: updatedSettings }));
    } else {
      updateLocal((prev) => ({ ...prev, settings: updatedSettings }));
      saveCachedDeveloperProfile(publicDev);
      if (currentUser) {
        addLocalAudit(
          currentUser,
          'UPDATE_SETTINGS',
          'Global',
          `Mode registrasi: ${updatedSettings.registrationMode}.`,
        );
      }
    }
    try {
      const localSnap = loadLocalSnapshot();
      saveLocalSnapshot({ ...localSnap, settings: updatedSettings });
    } catch {
      // ignore local cache fallback error
    }
    notify(
      'success',
      mode === 'cloud'
        ? 'Pengaturan global & profil pengembang berhasil disimpan ke cloud.'
        : 'Profil pengembang disimpan di perangkat ini (Mode Demo). Untuk sinkron antar perangkat, login Google sebagai Admin.',
    );
  };

  const handleSaveHeroSlides = async (slides: HeroSlide[]) => {
    const cleaned = slides.map((s) => ({
      id: s.id,
      imageDataUrl: s.imageDataUrl,
      ...(s.caption?.trim() ? { caption: s.caption.trim().slice(0, 120) } : {}),
    }));
    if (mode === 'cloud') {
      await savePublicHeroSlides(cleaned);
      if (currentUser) {
        await appendCloudAuditLog(
          currentUser,
          'UPDATE_HERO_SLIDES',
          'Halaman Utama',
          `Memperbarui galeri foto slide (${cleaned.length} foto).`,
        );
      }
    } else {
      saveCachedHeroSlides(cleaned);
      if (currentUser) {
        addLocalAudit(
          currentUser,
          'UPDATE_HERO_SLIDES',
          'Halaman Utama',
          `Memperbarui galeri foto slide (${cleaned.length} foto).`,
        );
      }
    }
    setHeroSlides(cleaned);
    notify(
      'success',
      cleaned.length > 0
        ? `Galeri foto slide berhasil disimpan (${cleaned.length} foto).`
        : 'Galeri foto dikosongkan. Halaman utama kembali memakai gambar bawaan.',
    );
  };

  // Master Class & Student handlers (Admin only)
  const handleSaveMasterClass = async (mc: MasterClass) => {
    const scoped: MasterClass = { ...mc, schoolId: mc.schoolId || userSchoolId };
    if (mode === 'cloud') {
      await cloudPutDoc('masterClasses', scoped);
      setSnapshot((prev) => ({
        ...prev,
        masterClasses: (prev.masterClasses || []).some((m) => m.id === scoped.id)
          ? (prev.masterClasses || []).map((m) => (m.id === scoped.id ? scoped : m))
          : [...(prev.masterClasses || []), scoped],
      }));
    } else {
      updateLocal((prev) => ({
        ...prev,
        masterClasses: (prev.masterClasses || []).some((m) => m.id === scoped.id)
          ? (prev.masterClasses || []).map((m) => (m.id === scoped.id ? scoped : m))
          : [...(prev.masterClasses || []), scoped],
      }));
    }
    notify('success', `Kelas master ${scoped.name} berhasil disimpan.`);
  };

  const handleDeleteMasterClass = async (id: string) => {
    const target = (snapshot.masterClasses || []).find((m) => m.id === id);
    setConfirmState({
      open: true,
      title: `Hapus Kelas Master ${target?.name || ''}?`,
      description: 'Daftar siswa master di dalam kelas ini akan ikut terhapus dari master data sekolah.',
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, open: false }));
        if (mode === 'cloud') {
          const children = (snapshot.masterStudents || []).filter((s) => s.masterClassId === id);
          await Promise.all(children.map((s) => cloudDeleteDoc('masterStudents', s.id)));
          await cloudDeleteDoc('masterClasses', id);
        }
        const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
          ...prev,
          masterClasses: (prev.masterClasses || []).filter((m) => m.id !== id),
          masterStudents: (prev.masterStudents || []).filter((s) => s.masterClassId !== id),
        });
        if (mode === 'cloud') setSnapshot(apply);
        else updateLocal(apply);
        notify('info', 'Kelas master berhasil dihapus.');
      },
    });
  };

  const handleSaveMasterStudent = async (ms: MasterStudent) => {
    const scoped: MasterStudent = { ...ms, schoolId: ms.schoolId || userSchoolId };
    const mergeSorted = (list: MasterStudent[]) =>
      sortStudentsAlphabetically(
        list.some((s) => s.id === scoped.id)
          ? list.map((s) => (s.id === scoped.id ? scoped : s))
          : [...list, scoped],
      );
    const nextMasterList = sortStudentsAlphabetically(
      (snapshot.masterStudents || [])
        .filter((s) => s.masterClassId === scoped.masterClassId && s.id !== scoped.id)
        .concat(scoped),
    );
    const position = nextMasterList.findIndex((s) => s.id === scoped.id) + 1;

    if (mode === 'cloud') {
      await cloudPutDoc('masterStudents', scoped);
      setSnapshot((prev) => ({
        ...prev,
        masterStudents: mergeSorted(prev.masterStudents || []),
      }));
    } else {
      updateLocal((prev) => ({
        ...prev,
        masterStudents: mergeSorted(prev.masterStudents || []),
      }));
    }
    notify(
      'success',
      `Siswa master ${scoped.name} disimpan di urutan ke-${position} sesuai alfabet (A–Z).`,
    );
  };

  const handleBulkImportMasterStudents = async (list: MasterStudent[]) => {
    const scopedList = list.map((ms) => ({ ...ms, schoolId: ms.schoolId || userSchoolId }));
    if (mode === 'cloud') {
      await Promise.all(scopedList.map((ms) => cloudPutDoc('masterStudents', ms)));
      setSnapshot((prev) => ({
        ...prev,
        masterStudents: sortStudentsAlphabetically([...(prev.masterStudents || []), ...scopedList]),
      }));
    } else {
      updateLocal((prev) => ({
        ...prev,
        masterStudents: sortStudentsAlphabetically([...(prev.masterStudents || []), ...scopedList]),
      }));
    }
    notify('success', `${scopedList.length} siswa master berhasil diimpor dan diurutkan A–Z.`);
  };

  const handleDeleteMasterStudent = async (id: string) => {
    setConfirmState({
      open: true,
      title: 'Hapus Siswa Master?',
      description: 'Siswa akan dihapus dari daftar master kelas sekolah.',
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, open: false }));
        if (mode === 'cloud') await cloudDeleteDoc('masterStudents', id);
        const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
          ...prev,
          masterStudents: (prev.masterStudents || []).filter((s) => s.id !== id),
        });
        if (mode === 'cloud') setSnapshot(apply);
        else updateLocal(apply);
        notify('info', 'Siswa master berhasil dihapus.');
      },
    });
  };

  const handleSeedMasterCloud = async () => {
    try {
      const seeded = await seedCloudMasterData(userSchoolId);
      setSnapshot((prev) => ({
        ...prev,
        masterClasses: seeded.masterClasses,
        masterStudents: seeded.masterStudents,
      }));
      notify('success', `${seeded.masterClasses.length} kelas master & ${seeded.masterStudents.length} siswa contoh dimuat ke cloud!`);
    } catch (err) {
      console.error(err);
      notify('error', 'Gagal memuat data master contoh ke Firestore.');
    }
  };

  // BK Counseling Case CRUD handlers
  const handleSaveBkCase = async (item: BkCase) => {
    const scoped: BkCase = { ...item, schoolId: item.schoolId || userSchoolId };
    if (mode === 'cloud') {
      await cloudPutDoc('bkCases', scoped);
      setSnapshot((prev) => ({
        ...prev,
        bkCases: (prev.bkCases || []).some((c) => c.id === scoped.id)
          ? (prev.bkCases || []).map((c) => (c.id === scoped.id ? scoped : c))
          : [...(prev.bkCases || []), scoped],
      }));
    } else {
      updateLocal((prev) => ({
        ...prev,
        bkCases: (prev.bkCases || []).some((c) => c.id === scoped.id)
          ? (prev.bkCases || []).map((c) => (c.id === scoped.id ? scoped : c))
          : [...(prev.bkCases || []), scoped],
      }));
    }
    notify('success', `Catatan konseling untuk ${scoped.studentName} berhasil disimpan.`);
  };

  const handleDeleteBkCase = async (id: string) => {
    setConfirmState({
      open: true,
      title: 'Hapus Catatan Konseling BK?',
      description: 'Catatan tindak lanjut ini akan dihapus permanen.',
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, open: false }));
        if (mode === 'cloud') await cloudDeleteDoc('bkCases', id);
        const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
          ...prev,
          bkCases: (prev.bkCases || []).filter((c) => c.id !== id),
        });
        if (mode === 'cloud') setSnapshot(apply);
        else updateLocal(apply);
        notify('info', 'Catatan konseling BK dihapus.');
      },
    });
  };

  // Administrasi Guru CRUD, Revision, Archive & Template handlers
  const appendRevision = async (
    docType: DocumentRevision['docType'],
    docId: string,
    version: number,
    summary: string,
  ) => {
    if (!currentUser) return;
    const rev: DocumentRevision = {
      id: createSafeId('rev'),
      ownerId: currentUser.uid,
      schoolId: userSchoolId,
      docType,
      docId,
      version: Math.max(1, Math.round(version || 1)),
      summary: (summary || 'Pembaruan dokumen').slice(0, 500),
      changedByUid: currentUser.uid,
      changedByName: currentUser.fullName,
      createdAt: new Date().toISOString(),
    };
    const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
      ...prev,
      documentRevisions: [rev, ...(prev.documentRevisions || [])].slice(0, 200),
    });
    if (mode === 'cloud') {
      try {
        await cloudPutDoc('documentRevisions', rev);
        setSnapshot(apply);
      } catch (err) {
        console.error('Failed to record revision:', err);
      }
    } else {
      updateLocal(apply);
    }
  };

  const upsertArrayItem = <T extends { id: string }>(list: T[] | undefined, item: T): T[] => {
    const arr = list || [];
    return arr.some((x) => x.id === item.id) ? arr.map((x) => (x.id === item.id ? item : x)) : [item, ...arr];
  };

  const handleSaveCalendar = async (cal: SchoolCalendar, summary: string) => {
    if (!currentUser || currentUser.role !== 'admin') {
      notify('error', 'Hanya Admin sekolah yang dapat mengubah kalender resmi.');
      return;
    }
    if ((cal.schoolId || DEFAULT_SCHOOL_ID) !== userSchoolId) {
      notify('error', 'Anda hanya dapat mengelola kalender resmi sekolah Anda sendiri.');
      return;
    }
    const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
      ...prev,
      schoolCalendars: upsertArrayItem(prev.schoolCalendars, cal),
    });
    if (mode === 'cloud') {
      await cloudPutDoc('schoolCalendars', cal);
      setSnapshot(apply);
    } else {
      updateLocal(apply);
    }
    await appendRevision('kalender', cal.id, cal.version, summary);
    notify(
      'success',
      cal.status === 'published'
        ? `Kalender resmi v${cal.version} berhasil diterbitkan.`
        : `Draf kalender v${cal.version} berhasil disimpan.`,
    );
  };

  const handleDeleteCalendar = async (cal: SchoolCalendar) => {
    if (!currentUser || currentUser.role !== 'admin') {
      notify('error', 'Hanya Admin sekolah yang dapat menghapus kalender resmi.');
      return;
    }
    if ((cal.schoolId || DEFAULT_SCHOOL_ID) !== userSchoolId) {
      notify('error', 'Anda hanya dapat menghapus kalender resmi sekolah Anda sendiri.');
      return;
    }
    setConfirmState({
      open: true,
      title: `Hapus Kalender Semester ${cal.semester}?`,
      description: `Kalender Pendidikan TA ${cal.academicYear} Semester ${cal.semester} (v${cal.version}) beserta ${cal.events.length} agenda resminya akan dihapus permanen. Dokumen Rincian Minggu Efektif yang sudah tersimpan tidak ikut terhapus.`,
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, open: false }));
        const now = new Date().toISOString();
        const linkedAnalyses = (snapshot.calendarAnalyses || []).filter(
          (a) => a.linkedCalendarId === cal.id,
        );
        const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
          ...prev,
          schoolCalendars: (prev.schoolCalendars || []).filter((c) => c.id !== cal.id),
          calendarAnalyses: (prev.calendarAnalyses || []).map((a) =>
            a.linkedCalendarId === cal.id
              ? {
                  ...a,
                  linkedCalendarId: '',
                  analysisStatus:
                    a.analysisStatus === 'approved' ? ('needs_verification' as const) : a.analysisStatus,
                  updatedAt: now,
                }
              : a,
          ),
        });
        try {
          if (mode === 'cloud') {
            await cloudDeleteDoc('schoolCalendars', cal.id);
            for (const linked of linkedAnalyses) {
              await cloudPutDoc('calendarAnalyses', {
                ...linked,
                linkedCalendarId: '',
                analysisStatus:
                  linked.analysisStatus === 'approved' ? 'needs_verification' : linked.analysisStatus,
                updatedAt: now,
              }).catch((err) => console.warn('Gagal memperbarui tautan analisis kalender:', err));
            }
            setSnapshot(apply);
            await appendCloudAuditLog(
              currentUser,
              'DELETE_CALENDAR',
              cal.id,
              `Menghapus kalender TA ${cal.academicYear} Semester ${cal.semester} (v${cal.version}).`,
            );
          } else {
            updateLocal(apply);
            addLocalAudit(
              currentUser,
              'DELETE_CALENDAR',
              cal.id,
              `Menghapus kalender TA ${cal.academicYear} Semester ${cal.semester} (v${cal.version}).`,
            );
          }
          notify(
            'info',
            `Kalender Pendidikan TA ${cal.academicYear} Semester ${cal.semester} berhasil dihapus.`,
          );
        } catch (err) {
          console.error('Gagal menghapus kalender:', err);
          notify('error', 'Gagal menghapus kalender. Periksa koneksi atau hak akses Admin Anda.');
        }
      },
    });
  };

  const isYmdDate = (val?: string) => typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);

  const clampOptionalString = (val: string | undefined, max: number): string | undefined => {
    if (typeof val !== 'string') return undefined;
    return val.length > max ? val.slice(0, max) : val;
  };

  const clampAcademicYear = (val?: string): string => {
    const trimmed = String(val ?? '').trim().slice(0, 20);
    return trimmed.length >= 4 ? trimmed : '2026/2027';
  };

  const CALENDAR_ANALYSIS_REQUIRED_KEYS = [
    'id', 'schoolId', 'schoolName', 'fileName', 'fileSize', 'mimeType', 'fileExt',
    'storageMode', 'uploadedByUid', 'uploadedByName', 'uploadedAt', 'academicYear',
    'semesterScope', 'semesterSpans', 'extractedEvents', 'conflicts', 'warnings',
    'calcConfig', 'analysisStatus', 'version', 'createdAt', 'updatedAt',
  ] as const;

  const CALENDAR_ANALYSIS_ALLOWED_KEYS = new Set<string>([
    ...CALENDAR_ANALYSIS_REQUIRED_KEYS,
    'storagePath', 'downloadUrl', 'localFileId', 'pageCount', 'issuerName', 'region',
    'schoolYearStart', 'schoolYearEnd', 'rawAiSummary', 'reviewedByUid', 'reviewedByName',
    'reviewedAt', 'approvedByUid', 'approvedByName', 'approvedAt', 'rejectionNote',
    'revisionNote', 'previousCalendarId', 'linkedCalendarId',
  ]);

  const CALENDAR_ANALYSIS_MUTABLE_KEYS = new Set<string>([
    'storageMode', 'storagePath', 'downloadUrl', 'localFileId', 'pageCount', 'issuerName',
    'region', 'academicYear', 'semesterScope', 'schoolYearStart', 'schoolYearEnd',
    'semesterSpans', 'extractedEvents', 'conflicts', 'warnings', 'rawAiSummary',
    'calcConfig', 'analysisStatus', 'reviewedByUid', 'reviewedByName', 'reviewedAt',
    'approvedByUid', 'approvedByName', 'approvedAt', 'rejectionNote', 'revisionNote',
    'version', 'previousCalendarId', 'linkedCalendarId', 'updatedAt',
  ]);

  const sanitizeCalendarAnalysisRecord = (record: CalendarAnalysisRecord): CalendarAnalysisRecord => {
    const nowIso = new Date().toISOString();
    const safeIso = (val?: string) =>
      typeof val === 'string' && val.length >= 10 && val.length <= 40 ? val : nowIso;
    const safeSpans = (Array.isArray(record.semesterSpans) ? record.semesterSpans : [])
      .filter((s) => (s?.semester === 'Ganjil' || s?.semester === 'Genap') && isYmdDate(s?.startDate) && isYmdDate(s?.endDate))
      .slice(0, 6);
    const safeEvents = (Array.isArray(record.extractedEvents) ? record.extractedEvents : [])
      .filter((e) => e && typeof e === 'object' && !Array.isArray(e))
      .slice(0, 150);
    const safeConflicts = (Array.isArray(record.conflicts) ? record.conflicts : [])
      .filter((c) => c && typeof c === 'object' && !Array.isArray(c))
      .slice(0, 50);
    const safeWarnings = (Array.isArray(record.warnings) ? record.warnings : [])
      .filter((w): w is string => typeof w === 'string')
      .slice(0, 40);
    const rawPageCount = Number(record.pageCount);
    const safePageCount =
      record.pageCount !== undefined && record.pageCount !== null && Number.isFinite(rawPageCount)
        ? Math.min(500, Math.max(0, Math.round(rawPageCount)))
        : undefined;
    const safeStorageMode: 'firebase_storage' | 'indexeddb' =
      record.storageMode === 'firebase_storage' ? 'firebase_storage' : 'indexeddb';
    const safeSemesterScope: 'Ganjil' | 'Genap' | 'Tahunan' =
      record.semesterScope === 'Ganjil' || record.semesterScope === 'Genap' || record.semesterScope === 'Tahunan'
        ? record.semesterScope
        : 'Ganjil';
    const validStatuses = new Set<CalendarAnalysisRecord['analysisStatus']>([
      'not_uploaded', 'processing', 'analyzed', 'needs_verification',
      'awaiting_approval', 'approved', 'rejected', 'superseded',
    ]);
    const safeStatus: CalendarAnalysisRecord['analysisStatus'] = validStatuses.has(record.analysisStatus)
      ? record.analysisStatus
      : 'analyzed';
    const safeSchoolName =
      typeof record.schoolName === 'string' && record.schoolName.length >= 1
        ? record.schoolName.length > 160
          ? record.schoolName.slice(0, 160)
          : record.schoolName
        : 'Sekolah';
    const safeFileName =
      typeof record.fileName === 'string' && record.fileName.length >= 1
        ? record.fileName.length > 200
          ? record.fileName.slice(0, 200)
          : record.fileName
        : 'kalender.pdf';
    const safeUploadedByName =
      typeof record.uploadedByName === 'string' && record.uploadedByName.length >= 1
        ? record.uploadedByName.length > 120
          ? record.uploadedByName.slice(0, 120)
          : record.uploadedByName
        : 'Admin';

    // Explicit allowlist object (no ...record spread) so unknown/legacy keys never fail hasOnly()
    const clean: CalendarAnalysisRecord = {
      id: record.id,
      schoolId: record.schoolId,
      schoolName: safeSchoolName,
      fileName: safeFileName,
      fileSize: Math.min(10485760, Math.max(0, Number.isFinite(Number(record.fileSize)) ? Math.round(Number(record.fileSize)) : 0)),
      mimeType: (record.mimeType || 'application/octet-stream').slice(0, 120),
      fileExt: (record.fileExt || 'pdf').slice(0, 16),
      storageMode: safeStorageMode,
      uploadedByUid: record.uploadedByUid,
      uploadedByName: safeUploadedByName,
      uploadedAt: safeIso(record.uploadedAt),
      academicYear: clampAcademicYear(record.academicYear),
      semesterScope: safeSemesterScope,
      semesterSpans: safeSpans,
      extractedEvents: safeEvents,
      conflicts: safeConflicts,
      warnings: safeWarnings,
      calcConfig:
        record.calcConfig && typeof record.calcConfig === 'object' && !Array.isArray(record.calcConfig)
          ? record.calcConfig
          : { ...DEFAULT_CALC_CONFIG },
      analysisStatus: safeStatus,
      version: Math.min(10000, Math.max(1, Math.round(Number(record.version) || 1))),
      createdAt: safeIso(record.createdAt),
      updatedAt: safeIso(record.updatedAt),
    };

    const storagePath = clampOptionalString(record.storagePath, 320);
    if (storagePath !== undefined) clean.storagePath = storagePath;
    const downloadUrl = clampOptionalString(record.downloadUrl, 1000);
    if (downloadUrl !== undefined) clean.downloadUrl = downloadUrl;
    const localFileId = clampOptionalString(record.localFileId, 160);
    if (localFileId !== undefined) clean.localFileId = localFileId;
    if (safePageCount !== undefined) clean.pageCount = safePageCount;
    const issuerName = clampOptionalString(record.issuerName, 160);
    if (issuerName !== undefined) clean.issuerName = issuerName;
    const region = clampOptionalString(record.region, 120);
    if (region !== undefined) clean.region = region;
    if (record.schoolYearStart !== undefined) {
      clean.schoolYearStart =
        record.schoolYearStart === '' || isYmdDate(record.schoolYearStart) ? record.schoolYearStart : '';
    }
    if (record.schoolYearEnd !== undefined) {
      clean.schoolYearEnd =
        record.schoolYearEnd === '' || isYmdDate(record.schoolYearEnd) ? record.schoolYearEnd : '';
    }
    const rawAiSummary = clampOptionalString(record.rawAiSummary, 1200);
    if (rawAiSummary !== undefined) clean.rawAiSummary = rawAiSummary;
    const reviewedByUid = clampOptionalString(record.reviewedByUid, 128);
    if (reviewedByUid !== undefined) clean.reviewedByUid = reviewedByUid;
    const reviewedByName = clampOptionalString(record.reviewedByName, 120);
    if (reviewedByName !== undefined) clean.reviewedByName = reviewedByName;
    if (record.reviewedAt) clean.reviewedAt = safeIso(record.reviewedAt);
    const approvedByUid = clampOptionalString(record.approvedByUid, 128);
    if (approvedByUid !== undefined) clean.approvedByUid = approvedByUid;
    const approvedByName = clampOptionalString(record.approvedByName, 120);
    if (approvedByName !== undefined) clean.approvedByName = approvedByName;
    if (record.approvedAt) clean.approvedAt = safeIso(record.approvedAt);
    const rejectionNote = clampOptionalString(record.rejectionNote, 1000);
    if (rejectionNote !== undefined) clean.rejectionNote = rejectionNote;
    const revisionNote = clampOptionalString(record.revisionNote, 1000);
    if (revisionNote !== undefined) clean.revisionNote = revisionNote;
    const previousCalendarId = clampOptionalString(record.previousCalendarId, 160);
    if (previousCalendarId !== undefined) clean.previousCalendarId = previousCalendarId;
    const linkedCalendarId = clampOptionalString(record.linkedCalendarId, 160);
    if (linkedCalendarId !== undefined) clean.linkedCalendarId = linkedCalendarId;

    return clean;
  };

  const diagnoseCalendarAnalysisFailure = async (payload: CalendarAnalysisRecord): Promise<string> => {
    const issues: string[] = [];
    const payloadObj = payload as unknown as Record<string, unknown>;
    const payloadKeys = Object.keys(payloadObj).filter((k) => payloadObj[k] !== undefined);
    const missing = CALENDAR_ANALYSIS_REQUIRED_KEYS.filter((k) => !(k in payloadObj) || payloadObj[k] === undefined);
    if (missing.length > 0) issues.push(`missing:${missing.join(',')}`);
    const extra = payloadKeys.filter((k) => !CALENDAR_ANALYSIS_ALLOWED_KEYS.has(k));
    if (extra.length > 0) issues.push(`extra:${extra.join(',')}`);

    const idRe = /^[a-zA-Z0-9_-]+$/;
    if (typeof payload.id !== 'string' || !idRe.test(payload.id) || payload.id.length > 160) issues.push('id');
    if (typeof payload.schoolId !== 'string' || !idRe.test(payload.schoolId) || payload.schoolId.length > 80) issues.push('schoolId');
    if (typeof payload.uploadedByUid !== 'string' || !idRe.test(payload.uploadedByUid) || payload.uploadedByUid.length > 160) issues.push(`uploadedByUid(${String(payload.uploadedByUid)})`);
    if (typeof payload.schoolName !== 'string' || payload.schoolName.length < 1 || payload.schoolName.length > 160) issues.push(`schoolName(${payload.schoolName?.length})`);
    if (typeof payload.fileName !== 'string' || payload.fileName.length < 1 || payload.fileName.length > 200) issues.push(`fileName(${payload.fileName?.length})`);
    if (typeof payload.uploadedByName !== 'string' || payload.uploadedByName.length < 1 || payload.uploadedByName.length > 120) issues.push(`uploadedByName(${payload.uploadedByName?.length})`);
    if (payload.schoolYearStart !== undefined && payload.schoolYearStart !== '' && !isYmdDate(payload.schoolYearStart)) issues.push('schoolYearStart');
    if (payload.schoolYearEnd !== undefined && payload.schoolYearEnd !== '' && !isYmdDate(payload.schoolYearEnd)) issues.push('schoolYearEnd');
    if (Array.isArray(payload.extractedEvents) && payload.extractedEvents.length > 150) issues.push(`extractedEvents(${payload.extractedEvents.length})`);
    if (Array.isArray(payload.warnings) && payload.warnings.length > 40) issues.push(`warnings(${payload.warnings.length})`);

    try {
      const existingRaw = await fetchCloudDocRaw('calendarAnalyses', payload.id);
      if (existingRaw) {
        if (existingRaw.schoolId !== payload.schoolId) {
          issues.push(`schoolIdDiff(db:${String(existingRaw.schoolId)},new:${payload.schoolId})`);
        }
        if (existingRaw.createdAt !== payload.createdAt) {
          issues.push('createdAtDiff');
        }
        const allKeys = new Set([...Object.keys(existingRaw), ...payloadKeys]);
        const blockedChanged: string[] = [];
        for (const k of allKeys) {
          if (CALENDAR_ANALYSIS_MUTABLE_KEYS.has(k)) continue;
          const oldVal = existingRaw[k];
          const newVal = payloadObj[k];
          if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
            blockedChanged.push(k);
          }
        }
        if (blockedChanged.length > 0) {
          issues.push(`immutableChanged:${blockedChanged.join(',')}`);
        }
      } else {
        issues.push('docBaru(create)');
      }
    } catch (readErr) {
      issues.push(`readExisting:${extractFirestoreErrorCode(readErr) || 'denied'}`);
    }

    return issues.length > 0 ? ` | cek: ${issues.join('; ')}` : '';
  };

  const handleSaveCalendarAnalysis = async (
    record: CalendarAnalysisRecord,
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!currentUser || currentUser.role !== 'admin') {
      const msg = 'Hanya Admin sekolah yang dapat menyimpan analisis kalender.';
      notify('error', msg);
      return { ok: false, error: msg };
    }
    const sanitized = sanitizeCalendarAnalysisRecord(record);
    if ((sanitized.schoolId || DEFAULT_SCHOOL_ID) !== userSchoolId) {
      const msg = `Anda hanya dapat menyimpan analisis kalender untuk sekolah Anda sendiri (dokumen: ${sanitized.schoolId}, akun: ${userSchoolId}).`;
      notify('error', msg);
      return { ok: false, error: msg };
    }
    const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
      ...prev,
      calendarAnalyses: upsertArrayItem(prev.calendarAnalyses, sanitized),
    });
    try {
      if (mode === 'cloud') {
        await cloudPutDoc('calendarAnalyses', sanitized);
        setSnapshot(apply);
      } else {
        updateLocal(apply);
      }
      return { ok: true };
    } catch (err) {
      console.error('Gagal menyimpan analisis kalender:', err);
      const msg = formatSaveErrorMessage(
        err,
        'Gagal menyimpan analisis kalender. Periksa koneksi atau hak akses Admin sekolah Anda.',
      );
      const diag = mode === 'cloud' ? await diagnoseCalendarAnalysisFailure(sanitized) : '';
      const detail = `${msg} [koleksi: calendarAnalyses, sekolah: ${userSchoolId}${diag}]`;
      notify('error', msg);
      return { ok: false, error: detail };
    }
  };

  const handleApproveCalendarAnalysis = async (
    record: CalendarAnalysisRecord,
    targetSemester: Semester,
    startDate: string,
    endDate: string,
    previousCalendar: SchoolCalendar | null,
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!currentUser || currentUser.role !== 'admin') {
      const msg = 'Hanya Admin sekolah yang dapat mengesahkan kalender resmi.';
      notify('error', msg);
      return { ok: false, error: msg };
    }
    if (!isYmdDate(startDate) || !isYmdDate(endDate) || endDate < startDate) {
      const msg = 'Rentang tanggal mulai dan akhir semester harus valid (YYYY-MM-DD).';
      notify('warning', msg);
      return { ok: false, error: msg };
    }
    const now = new Date().toISOString();
    const sanitizedInput = sanitizeCalendarAnalysisRecord(record);
    if ((sanitizedInput.schoolId || DEFAULT_SCHOOL_ID) !== userSchoolId) {
      const msg = `Anda hanya dapat mengesahkan kalender resmi untuk sekolah Anda sendiri (dokumen: ${sanitizedInput.schoolId}, akun: ${userSchoolId}).`;
      notify('error', msg);
      return { ok: false, error: msg };
    }
    const mappedEvents = sanitizedInput.extractedEvents
      .filter((e) => e.semester === 'Tahunan' || e.semester === targetSemester)
      .filter((e) => isYmdDate(e.startDate) && e.name.trim())
      .map((e) =>
        mapExtractedToLegacyEvent({
          ...e,
          endDate: isYmdDate(e.endDate) && e.endDate >= e.startDate ? e.endDate : e.startDate,
        }),
      )
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .slice(0, 150);

    const nextVersion = Math.min(10000, Math.max(1, previousCalendar ? previousCalendar.version + 1 : 1));
    const calId = previousCalendar?.id || createSafeId('cal');
    const summaryRaw = sanitizedInput.revisionNote?.trim()
      ? `Pengesahan AI Calendar Analyzer v${nextVersion}: ${sanitizedInput.revisionNote.trim()}`
      : `Pengesahan Kalender Resmi v${nextVersion} dari dokumen ${sanitizedInput.fileName}`;
    const summary = summaryRaw.slice(0, 500);

    const safeSchoolDays = Array.isArray(sanitizedInput.calcConfig?.schoolDays) && sanitizedInput.calcConfig.schoolDays.length > 0
      ? [...sanitizedInput.calcConfig.schoolDays].filter((d) => typeof d === 'number' && d >= 1 && d <= 7).sort((a, b) => a - b)
      : [1, 2, 3, 4, 5];

    const publishedCal: SchoolCalendar = {
      id: calId,
      schoolId: sanitizedInput.schoolId,
      schoolName: sanitizedInput.schoolName.slice(0, 160),
      academicYear: sanitizedInput.academicYear,
      semester: targetSemester,
      startDate,
      endDate,
      schoolDays: safeSchoolDays.length > 0 ? safeSchoolDays.slice(0, 7) : [1, 2, 3, 4, 5],
      status: 'published',
      version: nextVersion,
      changeSummary: summary,
      events: mappedEvents,
      updatedByUid: currentUser.uid,
      updatedByName: (currentUser.fullName || 'Admin').slice(0, 120),
      approvalStatus: 'approved',
      approvedByUid: currentUser.uid,
      approvedByName: (currentUser.fullName || 'Admin').slice(0, 120),
      approvedAt: now,
      analysisId: sanitizedInput.id.slice(0, 160),
      sourceFileName: sanitizedInput.fileName.slice(0, 200),
      calcConfig: sanitizedInput.calcConfig,
      createdAt: previousCalendar?.createdAt || now,
      updatedAt: now,
    };

    const approvedRecord: CalendarAnalysisRecord = sanitizeCalendarAnalysisRecord({
      ...sanitizedInput,
      analysisStatus: 'approved',
      linkedCalendarId: publishedCal.id,
      version: nextVersion,
      updatedAt: now,
    });

    const supersededList = (snapshot.calendarAnalyses || []).filter(
      (a) =>
        a.id !== approvedRecord.id &&
        a.schoolId === approvedRecord.schoolId &&
        a.linkedCalendarId === publishedCal.id &&
        a.analysisStatus === 'approved',
    );

    const apply = (prev: AppDataSnapshot): AppDataSnapshot => {
      const nextAnalyses = upsertArrayItem(prev.calendarAnalyses, approvedRecord).map((a) =>
        supersededList.some((s) => s.id === a.id)
          ? { ...a, analysisStatus: 'superseded' as const, updatedAt: now }
          : a,
      );
      return {
        ...prev,
        schoolCalendars: upsertArrayItem(prev.schoolCalendars, publishedCal),
        calendarAnalyses: nextAnalyses,
      };
    };

    let failedCollection = 'schoolCalendars';
    try {
      if (mode === 'cloud') {
        await cloudPutDoc('schoolCalendars', publishedCal);
        // Immediately sync local state for publishedCal so retries never create duplicate calendars
        setSnapshot((prev) => ({
          ...prev,
          schoolCalendars: upsertArrayItem(prev.schoolCalendars, publishedCal),
        }));
        failedCollection = 'calendarAnalyses';
        await cloudPutDoc('calendarAnalyses', approvedRecord);
        setSnapshot(apply);
        for (const oldA of supersededList) {
          try {
            await cloudPutDoc(
              'calendarAnalyses',
              sanitizeCalendarAnalysisRecord({
                ...oldA,
                analysisStatus: 'superseded',
                updatedAt: now,
              }),
            );
          } catch (supErr) {
            console.warn('Could not mark superseded calendar analysis:', supErr);
          }
        }
        try {
          await appendCloudAuditLog(
            currentUser,
            'APPROVE_CALENDAR',
            publishedCal.id,
            `Mengesahkan kalender TA ${publishedCal.academicYear} Semester ${publishedCal.semester} v${nextVersion} dari ${sanitizedInput.fileName}.`,
          );
        } catch (auditErr) {
          console.warn('Could not append audit log for calendar approval:', auditErr);
        }
      } else {
        updateLocal(apply);
        addLocalAudit(
          currentUser,
          'APPROVE_CALENDAR',
          publishedCal.id,
          `Mengesahkan kalender TA ${publishedCal.academicYear} Semester ${publishedCal.semester} v${nextVersion} dari ${sanitizedInput.fileName}.`,
        );
      }

      try {
        await appendRevision('kalender', publishedCal.id, publishedCal.version, summary);
      } catch (revErr) {
        console.warn('Could not append calendar revision:', revErr);
      }
      notify(
        'success',
        `Kalender Pendidikan TA ${publishedCal.academicYear} Semester ${publishedCal.semester} (v${nextVersion}) resmi disahkan dan tersedia untuk seluruh guru.`,
      );
      return { ok: true };
    } catch (err) {
      console.error('Gagal mengesahkan kalender resmi:', err);
      const msg = formatSaveErrorMessage(
        err,
        'Gagal mengesahkan kalender resmi. Periksa koneksi atau hak akses Admin sekolah Anda.',
      );
      const diag =
        mode === 'cloud' && failedCollection === 'calendarAnalyses'
          ? await diagnoseCalendarAnalysisFailure(approvedRecord)
          : '';
      const detail = `${msg} [koleksi: ${failedCollection}, sekolah: ${userSchoolId}${diag}]`;
      notify('error', msg);
      return { ok: false, error: detail };
    }
  };

  const handleDeleteCalendarAnalysis = async (
    id: string,
    storagePath?: string,
    localFileId?: string,
  ) => {
    if (!currentUser || currentUser.role !== 'admin') return;
    const target = (snapshot.calendarAnalyses || []).find((a) => a.id === id);
    if (target && (target.schoolId || DEFAULT_SCHOOL_ID) !== userSchoolId) {
      notify('error', 'Anda hanya dapat menghapus analisis kalender sekolah Anda sendiri.');
      return;
    }
    if (mode === 'cloud') {
      await cloudDeleteDoc('calendarAnalyses', id);
      if (storagePath) {
        await deleteCalendarFileFromCloud(storagePath).catch((err) =>
          console.warn('Could not remove cloud storage file:', err),
        );
      }
    }
    if (localFileId) {
      await deleteFileFromIndexedDb(localFileId).catch(() => {});
    }
    const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
      ...prev,
      calendarAnalyses: (prev.calendarAnalyses || []).filter((a) => a.id !== id),
    });
    if (mode === 'cloud') setSnapshot(apply);
    else updateLocal(apply);
    notify('info', 'Riwayat analisis kalender dihapus.');
  };

  const handleSavePersonalEvent = async (ev: TeacherCalendarEvent) => {
    if (!currentUser || currentUser.role !== 'admin') {
      notify('error', 'Hanya Admin sekolah yang dapat mengelola agenda kalender.');
      return;
    }
    const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
      ...prev,
      teacherCalendarEvents: upsertArrayItem(prev.teacherCalendarEvents, ev),
    });
    if (mode === 'cloud') {
      await cloudPutDoc('teacherCalendarEvents', ev);
      setSnapshot(apply);
    } else {
      updateLocal(apply);
    }
    notify('success', `Agenda pribadi "${ev.title}" tersimpan.`);
  };

  const handleDeletePersonalEvent = async (id: string) => {
    if (!currentUser || currentUser.role !== 'admin') {
      notify('error', 'Hanya Admin sekolah yang dapat menghapus agenda kalender.');
      return;
    }
    if (mode === 'cloud') await cloudDeleteDoc('teacherCalendarEvents', id);
    const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
      ...prev,
      teacherCalendarEvents: (prev.teacherCalendarEvents || []).filter((e) => e.id !== id),
    });
    if (mode === 'cloud') setSnapshot(apply);
    else updateLocal(apply);
    notify('info', 'Agenda pribadi dihapus.');
  };

  const handleSaveEffectiveWeekPlan = async (
    plan: EffectiveWeekPlan,
    summary: string,
    options?: SaveOptions,
  ): Promise<boolean> => {
    try {
      const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
        ...prev,
        effectiveWeeks: upsertArrayItem(prev.effectiveWeeks, plan),
      });
      if (mode === 'cloud') {
        await cloudPutDoc('effectiveWeeks', plan);
        setSnapshot(apply);
      } else {
        updateLocal(apply);
      }
      if (!options?.skipRevision) {
        await appendRevision('minggu_efektif', plan.id, plan.calendarVersion || 1, summary);
      }
      if (!options?.silent) {
        notify('success', 'Rincian Minggu Efektif berhasil disimpan.');
      }
      return true;
    } catch (err) {
      console.error('Gagal menyimpan rincian minggu efektif:', err);
      if (!options?.silent) {
        notify(
          'error',
          formatSaveErrorMessage(err, 'Gagal menyimpan Rincian Minggu Efektif.'),
        );
      }
      return false;
    }
  };

  const handleSaveCurriculumPlan = async (plan: CurriculumPlan, summary: string) => {
    try {
      const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
        ...prev,
        curriculumPlans: upsertArrayItem(prev.curriculumPlans, plan),
      });
      if (mode === 'cloud') {
        await cloudPutDoc('curriculumPlans', plan);
        setSnapshot(apply);
      } else {
        updateLocal(apply);
      }
      await appendRevision(plan.planType, plan.id, plan.version, summary);
      notify('success', `${plan.planType.toUpperCase()} "${plan.title || plan.subject}" berhasil disimpan.`);
    } catch (err) {
      console.error('Gagal menyimpan CP/ATP:', err);
      notify('error', formatSaveErrorMessage(err, `Gagal menyimpan ${plan.planType.toUpperCase()}. Silakan coba lagi.`));
    }
  };

  const handleDeleteCurriculumPlan = async (id: string) => {
    const target = (snapshot.curriculumPlans || []).find((p) => p.id === id);
    const label = target?.planType === 'atp' ? 'ATP' : 'CP';
    const docName = target ? (target.title || target.element || target.subject) : 'dokumen ini';
    const linkedRppCount =
      target?.planType === 'atp'
        ? (snapshot.lessonPlans || []).filter((r) => r.atpId === id).length
        : 0;
    const rppNote =
      linkedRppCount > 0
        ? ` (${linkedRppCount} RPP yang merujuk ATP ini tetap tersimpan.)`
        : '';

    setConfirmState({
      open: true,
      title: `Hapus ${label}?`,
      description: `${label} "${docName}"${target ? ` (TA ${target.academicYear} · Semester ${target.semester})` : ''} akan dihapus permanen. TP pada Bank TP Nilai tidak ikut terhapus.${rppNote}`,
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, open: false }));
        try {
          if (mode === 'cloud') await cloudDeleteDoc('curriculumPlans', id);
          const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
            ...prev,
            curriculumPlans: (prev.curriculumPlans || []).filter((p) => p.id !== id),
          });
          if (mode === 'cloud') setSnapshot(apply);
          else updateLocal(apply);
          notify('info', `${label} "${docName}" berhasil dihapus.`);
        } catch (err) {
          console.error('Gagal menghapus dokumen kurikulum:', err);
          notify('error', `Gagal menghapus ${label}. Periksa koneksi internet dan coba lagi.`);
        }
      },
    });
  };

  const handleSaveTpAtpMapping = async (
    doc: TpAtpMappingDoc,
    summary: string,
    options?: SaveOptions,
  ): Promise<boolean> => {
    const label = `${doc.subject} (Fase ${doc.phase} · ${doc.semester})`;
    try {
      const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
        ...prev,
        tpAtpMappings: upsertArrayItem(prev.tpAtpMappings, doc),
      });
      if (mode === 'cloud') {
        await cloudPutDoc('tpAtpMappings', doc);
        setSnapshot(apply);
      } else {
        updateLocal(apply);
      }
      if (!options?.skipRevision) {
        await appendRevision('atp', doc.id, doc.version, summary);
      }
      if (!options?.silent) {
        notify('success', `Pemetaan TP–ATP "${label}" berhasil disimpan.`);
      }
      return true;
    } catch (err) {
      console.error('Gagal menyimpan pemetaan TP–ATP:', err);
      if (!options?.silent) {
        notify(
          'error',
          formatSaveErrorMessage(err, 'Gagal menyimpan pemetaan TP–ATP. Silakan coba lagi.'),
        );
      }
      return false;
    }
  };

  const handleDeleteTpAtpMapping = async (id: string) => {
    const target = (snapshot.tpAtpMappings || []).find((m) => m.id === id);
    const label = target
      ? `${target.subject} (Fase ${target.phase} · ${target.semester})`
      : 'dokumen pemetaan ini';
    setConfirmState({
      open: true,
      title: 'Hapus Pemetaan TP–ATP?',
      description: `Dokumen "${label}" beserta draf ATP AI di dalamnya akan dihapus permanen. Data TP di Bank TP dan nilai siswa tidak terpengaruh.`,
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, open: false }));
        try {
          if (mode === 'cloud') await cloudDeleteDoc('tpAtpMappings', id);
          const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
            ...prev,
            tpAtpMappings: (prev.tpAtpMappings || []).filter((m) => m.id !== id),
          });
          if (mode === 'cloud') setSnapshot(apply);
          else updateLocal(apply);
          notify('info', `Pemetaan TP–ATP "${label}" berhasil dihapus.`);
        } catch (err) {
          console.error('Gagal menghapus pemetaan TP–ATP:', err);
          notify('error', 'Gagal menghapus pemetaan TP–ATP. Periksa koneksi internet dan coba lagi.');
        }
      },
    });
  };

  const handleSaveMaterial = async (material: LearningMaterial) => {
    try {
      const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
        ...prev,
        learningMaterials: upsertArrayItem(prev.learningMaterials, material),
      });
      if (mode === 'cloud') {
        await cloudPutDoc('learningMaterials', material);
        setSnapshot(apply);
      } else {
        updateLocal(apply);
      }
      notify('success', `Materi "${material.name}" berhasil disimpan.`);
    } catch (err) {
      console.error('Gagal menyimpan materi:', err);
      notify('error', 'Gagal menyimpan materi. Periksa koneksi internet dan coba lagi.');
    }
  };

  const handleDeleteMaterial = (materialId: string) => {
    const target = (snapshot.learningMaterials || []).find((m) => m.id === materialId);
    const label = target?.name || 'materi ini';
    const linkedTps = snapshot.learningObjectives.filter(
      (tp) => Array.isArray(tp.materialIds) && tp.materialIds.includes(materialId),
    );
    setConfirmState({
      open: true,
      title: 'Hapus Materi Pembelajaran?',
      description:
        linkedTps.length > 0
          ? `Materi "${label}" akan dihapus. Tautan dari ${linkedTps.length} TP akan dilepas, namun seluruh data TP, nilai siswa, dan rapor tetap aman.`
          : `Materi "${label}" akan dihapus permanen. Data TP dan nilai siswa tidak terpengaruh.`,
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, open: false }));
        try {
          if (mode === 'cloud') {
            await cloudDeleteDoc('learningMaterials', materialId);
            await Promise.all(
              linkedTps.map((tp) => {
                const nextIds = (tp.materialIds || []).filter((id) => id !== materialId);
                return cloudPutDoc('learningObjectives', {
                  ...tp,
                  materialIds: nextIds,
                  updatedAt: new Date().toISOString(),
                });
              }),
            );
          }
          const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
            ...prev,
            learningMaterials: (prev.learningMaterials || []).filter((m) => m.id !== materialId),
            learningObjectives: prev.learningObjectives.map((tp) =>
              Array.isArray(tp.materialIds) && tp.materialIds.includes(materialId)
                ? {
                    ...tp,
                    materialIds: tp.materialIds.filter((id) => id !== materialId),
                    updatedAt: new Date().toISOString(),
                  }
                : tp,
            ),
          });
          if (mode === 'cloud') setSnapshot(apply);
          else updateLocal(apply);
          notify('info', `Materi "${label}" berhasil dihapus.`);
        } catch (err) {
          console.error('Gagal menghapus materi:', err);
          notify('error', 'Gagal menghapus materi. Periksa koneksi internet dan coba lagi.');
        }
      },
    });
  };

  const handleSaveRpp = async (
    rpp: LessonPlan,
    summary: string,
    options?: SaveOptions,
  ): Promise<boolean> => {
    try {
      const existingDoc = (snapshot.lessonPlans || []).find((r) => r.id === rpp.id) || null;
      if (mode === 'cloud') {
        const fbUser = auth.currentUser;
        if (!fbUser) {
          const msg =
            'Sesi login Firebase belum aktif. Draf Anda tetap disimpan di perangkat; silakan login ulang lalu tekan Coba Simpan Lagi.';
          options?.onError?.(msg, 'unauthenticated');
          if (!options?.silent) notify('error', msg);
          return false;
        }
        if (fbUser.emailVerified === false) {
          const msg =
            'Email akun Anda belum terverifikasi sehingga aturan keamanan database menolak penyimpanan. Draf lokal tetap aman.';
          options?.onError?.(msg, 'permission-denied');
          if (!options?.silent) notify('error', msg);
          return false;
        }
      }

      const fallbackOwner = mode === 'cloud' ? auth.currentUser?.uid || currentUser?.uid || rpp.ownerId : currentUser?.uid || rpp.ownerId;
      let candidatePlan: LessonPlan = {
        ...rpp,
        driveFileId: rpp.driveFileId || existingDoc?.driveFileId,
        driveFolderId: rpp.driveFolderId || existingDoc?.driveFolderId,
        driveWebViewLink: rpp.driveWebViewLink || existingDoc?.driveWebViewLink,
      };

      // Step 1: Always keep lossless local copy in IndexedDB/localStorage so nothing is ever lost
      saveDraft(`rpp_${candidatePlan.id}`, candidatePlan);

      // Step 2: Save full JSON directly into the single connected official school Google Drive when active
      let savedToDrive = false;
      const driveTokenActive = Boolean(getInMemoryDriveAccessToken());
      const driveFolderMap = schoolBackupConfig?.folderMap;
      if (driveTokenActive && driveFolderMap?.rootFolderId) {
        try {
          const driveRes = await saveLessonPlanToDrive({
            plan: candidatePlan,
            folderMap: driveFolderMap,
            rppFolderId: schoolBackupConfig?.rppFolderId,
          });
          candidatePlan = {
            ...candidatePlan,
            driveFileId: driveRes.driveFileId,
            driveFolderId: driveRes.driveFolderId,
            driveWebViewLink: driveRes.driveWebViewLink,
            driveSyncedAt: driveRes.driveSyncedAt,
            driveChecksumSha256: driveRes.driveChecksumSha256,
            driveSyncStatus: 'synced',
            storageMode: 'google_drive',
          };
          savedToDrive = true;
          saveDraft(`rpp_${candidatePlan.id}`, candidatePlan);
        } catch (driveErr) {
          console.warn('Unggah RPP ke Google Drive sekolah belum berhasil, lanjut cadangan hybrid:', driveErr);
          candidatePlan = {
            ...candidatePlan,
            driveSyncStatus: 'error',
            storageMode: 'hybrid',
          };
        }
      } else if (schoolBackupConfig?.driveConnected) {
        candidatePlan = {
          ...candidatePlan,
          driveSyncStatus: 'pending_drive',
          storageMode: 'hybrid',
        };
      } else {
        candidatePlan = {
          ...candidatePlan,
          driveSyncStatus: candidatePlan.driveFileId ? candidatePlan.driveSyncStatus : undefined,
          storageMode: candidatePlan.storageMode || 'firebase',
        };
      }

      const sanitized = sanitizeLessonPlanForFirestore(candidatePlan, {
        fallbackOwnerId: fallbackOwner,
        fallbackSchoolId: userSchoolId,
        existingDoc,
      });
      const cleanRpp = stripUndefinedForFirestore(sanitized);

      const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
        ...prev,
        lessonPlans: upsertArrayItem(prev.lessonPlans, cleanRpp),
      });
      if (mode === 'cloud') {
        try {
          await cloudPutDoc(
            'lessonPlans',
            cleanRpp,
            existingDoc ? OperationType.UPDATE : OperationType.CREATE,
          );
        } catch (writeErr) {
          const writeCode = extractFirestoreErrorCode(writeErr);
          // Fallback: if Firestore rejects oversized document while Drive/IndexedDB already holds the full JSON,
          // store compact metadata index so dashboard, cross-device links & preview never break!
          if (writeCode === 'invalid-argument' && (savedToDrive || Boolean(candidatePlan.rpmData))) {
            const compactPayload = stripUndefinedForFirestore(
              buildCompactLessonPlanIndex(candidatePlan, {
                fallbackOwnerId: fallbackOwner,
                fallbackSchoolId: userSchoolId,
                existingDoc,
              }),
            );
            await cloudPutDoc(
              'lessonPlans',
              compactPayload,
              existingDoc ? OperationType.UPDATE : OperationType.CREATE,
            );
            // Keep lossless local draft intact so rpmData is never wiped when Firestore only holds index!
            saveDraft(`rpp_${candidatePlan.id}`, candidatePlan);
            options?.onCompactFallback?.(savedToDrive ? 'drive_only' : 'local_only');
            setSnapshot((prev) => ({
              ...prev,
              lessonPlans: upsertArrayItem(prev.lessonPlans, candidatePlan),
            }));
            if (!options?.silent) {
              notify(
                savedToDrive ? 'success' : 'warning',
                savedToDrive
                  ? `RPP/RPM "${cleanRpp.title}" tersimpan penuh di Google Drive sekolah & indeks database.`
                  : `RPP/RPM "${cleanRpp.title}" terlalu besar untuk database penuh. Indeks tersimpan di cloud, isi lengkap disimpan di perangkat ini — hubungkan Google Drive sekolah agar aman lintas perangkat.`,
              );
            }
            return true;
          }

          if (writeCode === 'permission-denied') {
            // Step A: Refresh Firebase ID token once in case JWT claims went stale during long AI generation or Drive popup
            let tokenVerified: boolean | null = null;
            try {
              const fbUser = auth.currentUser;
              if (fbUser) {
                await fbUser.getIdToken(true);
                const tokenRes = await fbUser.getIdTokenResult();
                tokenVerified = tokenRes.claims?.email_verified === true;
                await cloudPutDoc(
                  'lessonPlans',
                  cleanRpp,
                  existingDoc ? OperationType.UPDATE : OperationType.CREATE,
                );
                setSnapshot(apply);
                if (!options?.skipRevision) {
                  await appendRevision('rpp', cleanRpp.id, cleanRpp.version, summary);
                }
                if (currentUser) {
                  void recordConfirmedCloudWrite({
                    userId: currentUser.uid,
                    userName: currentUser.fullName,
                    schoolId: cleanRpp.schoolId,
                    module: 'RPP/RPM',
                    entityId: cleanRpp.id,
                    collectionName: 'lessonPlans',
                    operationType: existingDoc ? 'update' : 'create',
                  });
                }
                if (!options?.silent) {
                  notify(
                    'success',
                    savedToDrive
                      ? `RPP/RPM "${cleanRpp.title}" berhasil disimpan ke Google Drive sekolah.`
                      : `RPP/RPM "${cleanRpp.title}" berhasil disimpan.`,
                  );
                }
                return true;
              }
            } catch (retryErr) {
              const retryCode = extractFirestoreErrorCode(retryErr);
              if (retryCode !== 'permission-denied') {
                console.warn('Retry simpan RPP setelah refresh token gagal:', retryErr);
              }
            }

            let serverDoc: Record<string, unknown> | null = null;
            let readErrCode: string | null = null;
            try {
              serverDoc = await fetchCloudDocRaw('lessonPlans', cleanRpp.id);
            } catch (readErr) {
              readErrCode = extractFirestoreErrorCode(readErr);
              console.error('Diagnostik baca dokumen RPP server gagal:', readErr);
            }

            if (serverDoc) {
              const extraServerKeys = Object.keys(serverDoc).filter(
                (k) => !ALLOWED_LESSON_PLAN_KEYS.has(k),
              );
              const immutableDiffs = (['id', 'ownerId', 'schoolId', 'createdAt'] as const).filter(
                (k) => serverDoc?.[k] !== (cleanRpp as unknown as Record<string, unknown>)[k],
              );

              console.error('Diagnostik penolakan update RPP/RPM:', {
                path: `lessonPlans/${cleanRpp.id}`,
                immutableDiffs,
                extraServerKeys,
                serverKeyCount: Object.keys(serverDoc).length,
                incomingKeyCount: Object.keys(cleanRpp).length,
                rpmDataKeyCount: cleanRpp.rpmData ? Object.keys(cleanRpp.rpmData).length : 0,
              });

              if (extraServerKeys.length > 0) {
                const legacyMsg = `Dokumen RPP lama memiliki kolom yang tidak lagi didukung (${extraServerKeys.join(', ')}). Gunakan tombol Duplikasi untuk menyimpan salinan baru yang bersih — draf lokal tetap aman.`;
                saveDraft(`rpp_${candidatePlan.id}`, candidatePlan);
                options?.onIndexSaveFailed?.(savedToDrive ? 'drive_only' : 'local_only', legacyMsg);
                options?.onError?.(legacyMsg, 'permission-denied');
                if (savedToDrive) {
                  setSnapshot((prev) => ({
                    ...prev,
                    lessonPlans: upsertArrayItem(prev.lessonPlans, candidatePlan),
                  }));
                }
                if (!options?.silent) notify('warning', legacyMsg);
                return false;
              }

              if (immutableDiffs.length > 0) {
                const resyncedPayload = stripUndefinedForFirestore({
                  ...cleanRpp,
                  id: typeof serverDoc.id === 'string' ? serverDoc.id : cleanRpp.id,
                  ownerId:
                    typeof serverDoc.ownerId === 'string' ? serverDoc.ownerId : cleanRpp.ownerId,
                  schoolId:
                    typeof serverDoc.schoolId === 'string' ? serverDoc.schoolId : cleanRpp.schoolId,
                  createdAt:
                    typeof serverDoc.createdAt === 'string'
                      ? serverDoc.createdAt
                      : cleanRpp.createdAt,
                });
                await cloudPutDoc('lessonPlans', resyncedPayload, OperationType.UPDATE);
                setSnapshot((prev) => ({
                  ...prev,
                  lessonPlans: upsertArrayItem(prev.lessonPlans, {
                    ...candidatePlan,
                    ...resyncedPayload,
                  }),
                }));
                if (!options?.skipRevision) {
                  await appendRevision('rpp', resyncedPayload.id, resyncedPayload.version, summary);
                }
                if (currentUser) {
                  void recordConfirmedCloudWrite({
                    userId: currentUser.uid,
                    userName: currentUser.fullName,
                    schoolId: resyncedPayload.schoolId,
                    module: 'RPP/RPM',
                    entityId: resyncedPayload.id,
                    collectionName: 'lessonPlans',
                    operationType: 'update',
                  });
                }
                if (!options?.silent) {
                  notify(
                    'success',
                    savedToDrive
                      ? `RPP/RPM "${resyncedPayload.title}" berhasil disimpan ke Google Drive sekolah.`
                      : `RPP/RPM "${resyncedPayload.title}" berhasil disimpan.`,
                  );
                }
                return true;
              }
            }

            // Step B: When full lossless JSON is already safe in Google Drive, try storing the compact
            // Firestore index (omitting heavy rpmData while keeping all Drive links/checksums).
            let compactErrCode: string | null = null;
            if (savedToDrive) {
              try {
                const compactSourceDoc = serverDoc
                  ? {
                      id: typeof serverDoc.id === 'string' ? serverDoc.id : cleanRpp.id,
                      ownerId:
                        typeof serverDoc.ownerId === 'string' ? serverDoc.ownerId : cleanRpp.ownerId,
                      schoolId:
                        typeof serverDoc.schoolId === 'string'
                          ? serverDoc.schoolId
                          : cleanRpp.schoolId,
                      createdAt:
                        typeof serverDoc.createdAt === 'string'
                          ? serverDoc.createdAt
                          : cleanRpp.createdAt,
                    }
                  : existingDoc;
                const compactPayload = stripUndefinedForFirestore(
                  buildCompactLessonPlanIndex(candidatePlan, {
                    fallbackOwnerId: fallbackOwner,
                    fallbackSchoolId: userSchoolId,
                    existingDoc: compactSourceDoc,
                  }),
                );
                await cloudPutDoc(
                  'lessonPlans',
                  compactPayload,
                  serverDoc || existingDoc ? OperationType.UPDATE : OperationType.CREATE,
                );
                saveDraft(`rpp_${candidatePlan.id}`, candidatePlan);
                options?.onCompactFallback?.('drive_only');
                setSnapshot((prev) => ({
                  ...prev,
                  lessonPlans: upsertArrayItem(prev.lessonPlans, candidatePlan),
                }));
                if (!options?.skipRevision) {
                  await appendRevision('rpp', compactPayload.id, compactPayload.version, summary);
                }
                if (currentUser) {
                  void recordConfirmedCloudWrite({
                    userId: currentUser.uid,
                    userName: currentUser.fullName,
                    schoolId: compactPayload.schoolId,
                    module: 'RPP/RPM',
                    entityId: compactPayload.id,
                    collectionName: 'lessonPlans',
                    operationType: serverDoc || existingDoc ? 'update' : 'create',
                  });
                }
                if (!options?.silent) {
                  notify(
                    'success',
                    `RPP/RPM "${compactPayload.title}" tersimpan penuh di Google Drive sekolah & indeks database.`,
                  );
                }
                return true;
              } catch (compactErr) {
                compactErrCode = extractFirestoreErrorCode(compactErr);
                console.error('Diagnostik fallback indeks ringkas RPP/RPM gagal:', compactErr);
              }
            }

            // Step C: Bisect whether the 7 Google Drive metadata fields are what the server rejects
            // (e.g. stale deployed rules missing drive* keys or a Drive field regex mismatch).
            let noDriveErrCode: string | null = null;
            if (savedToDrive && !serverDoc) {
              try {
                const {
                  driveFileId: _d1,
                  driveFolderId: _d2,
                  driveWebViewLink: _d3,
                  driveSyncedAt: _d4,
                  driveSyncStatus: _d5,
                  driveChecksumSha256: _d6,
                  storageMode: _d7,
                  ...cleanWithoutDrive
                } = cleanRpp;
                void _d1;
                void _d2;
                void _d3;
                void _d4;
                void _d5;
                void _d6;
                void _d7;
                await cloudPutDoc('lessonPlans', cleanWithoutDrive, OperationType.CREATE);
                // Full RPP saved in Drive + full RPP (without drive* keys) saved in Firestore!
                saveDraft(`rpp_${candidatePlan.id}`, candidatePlan);
                options?.onCompactFallback?.('drive_only');
                setSnapshot((prev) => ({
                  ...prev,
                  lessonPlans: upsertArrayItem(prev.lessonPlans, candidatePlan),
                }));
                if (!options?.skipRevision) {
                  await appendRevision('rpp', candidatePlan.id, candidatePlan.version, summary);
                }
                if (!options?.silent) {
                  notify(
                    'warning',
                    `RPP/RPM "${cleanRpp.title}" berhasil disimpan di Google Drive sekolah & database (tanpa kolom tautan Drive karena server menolak kolom drive*).`,
                  );
                }
                return true;
              } catch (noDriveErr) {
                noDriveErrCode = extractFirestoreErrorCode(noDriveErr);
                console.error('Diagnostik simpan RPP tanpa kolom Drive juga gagal:', noDriveErr);
              }
            }

            // Also probe if minimal non-Drive required fields pass rules (strictly read-only comparison via log)
            const ruleIssues = diagnoseLessonPlanRulesFailure(
              cleanRpp as unknown as Record<string, unknown>,
              {
                uid: auth.currentUser?.uid,
                emailVerified: tokenVerified ?? auth.currentUser?.emailVerified,
                isCreate: !serverDoc,
              },
            );
            let approxKb = 0;
            try {
              approxKb = Math.round(JSON.stringify(cleanRpp).length / 1024);
            } catch {
              approxKb = -1;
            }
            const docStatusLabel = serverDoc
              ? 'ada'
              : readErrCode
                ? `baca_gagal:${readErrCode}`
                : 'baru';
            const ownerMatch = Boolean(auth.currentUser?.uid && cleanRpp.ownerId === auth.currentUser.uid);
            const dbTag = String(firebaseConfig.firestoreDatabaseId || 'default').slice(0, 18);
            const diagTag = `db=${dbTag}, doc=${docStatusLabel}, tokenVerif=${String(tokenVerified ?? auth.currentUser?.emailVerified)}, ownerCocok=${ownerMatch ? 'ya' : 'tidak'}, keys=${Object.keys(cleanRpp).length}, rpmKeys=${cleanRpp.rpmData ? Object.keys(cleanRpp.rpmData).length : 0}, drive=${cleanRpp.driveFileId ? 'ya' : 'tidak'}, ukuran=${approxKb}KB${compactErrCode ? `, compact=${compactErrCode}` : ''}${noDriveErrCode ? `, noDrive=${noDriveErrCode}` : ''}`;

            console.error(
              serverDoc
                ? 'Diagnostik penolakan update RPP/RPM (tanpa selisih immutable):'
                : 'Diagnostik penolakan create RPP/RPM:',
              {
                path: `lessonPlans/${cleanRpp.id}`,
                dbId: firebaseConfig.firestoreDatabaseId,
                uid: auth.currentUser?.uid,
                email: auth.currentUser?.email,
                emailVerified: auth.currentUser?.emailVerified,
                tokenVerified,
                readErrCode,
                compactErrCode,
                noDriveErrCode,
                ownerId: cleanRpp.ownerId,
                schoolId: cleanRpp.schoolId,
                keys: Object.keys(cleanRpp),
                rpmDataKeyCount: cleanRpp.rpmData ? Object.keys(cleanRpp.rpmData).length : 0,
                hasDriveFields: Boolean(cleanRpp.driveFileId),
                driveChecksumLen: cleanRpp.driveChecksumSha256?.length ?? 0,
                driveUrlOk: cleanRpp.driveWebViewLink
                  ? cleanRpp.driveWebViewLink.startsWith('https://')
                  : true,
                approxKb,
                ruleIssues,
              },
            );

            // Preserve full local draft so RPP NEVER disappears on refresh even if Drive succeeded
            saveDraft(`rpp_${candidatePlan.id}`, candidatePlan);
            if (savedToDrive) {
              const detail =
                ruleIssues.length > 0
                  ? `Detail: ${ruleIssues.join('; ')}.`
                  : serverDoc
                    ? 'Aturan server menolak pembaruan dokumen ini.'
                    : readErrCode
                      ? 'Gagal memeriksa status dokumen lama di server.'
                      : 'Aturan keamanan database server menolak penyimpanan dokumen ini.';
              const warningMsg = `RPP/RPM "${cleanRpp.title}" berhasil disimpan ke Google Drive sekolah, tetapi indeks database belum terperbarui (permission-denied). ${detail} [${diagTag}] Salinan lokal tetap dipertahankan di perangkat ini.`;
              setSnapshot((prev) => ({
                ...prev,
                lessonPlans: upsertArrayItem(prev.lessonPlans, candidatePlan),
              }));
              if (currentUser) {
                void recordFailedCloudWrite({
                  userId: currentUser.uid,
                  userName: currentUser.fullName,
                  schoolId: cleanRpp.schoolId,
                  module: 'RPP/RPM',
                  entityId: candidatePlan.id,
                  collectionName: 'lessonPlans',
                  operationType: serverDoc ? 'update' : 'create',
                  error: writeErr,
                  payload: candidatePlan as unknown as Record<string, unknown>,
                  baseVersion: candidatePlan.version,
                  baseUpdatedAt: candidatePlan.updatedAt,
                });
              }
              options?.onIndexSaveFailed?.('drive_only', warningMsg);
              options?.onError?.(warningMsg, 'permission-denied');
              if (!options?.silent) {
                notify('warning', warningMsg);
              }
              return false;
            }
          }
          // Even if Firestore update failed for another error, keep Drive save & local backup intact!
          if (savedToDrive) {
            saveDraft(`rpp_${candidatePlan.id}`, candidatePlan);
            const warningMsg = `RPP/RPM "${cleanRpp.title}" berhasil disimpan ke Google Drive sekolah, tetapi indeks database belum terperbarui (${writeCode}). Salinan lokal tetap aman di perangkat ini.`;
            setSnapshot((prev) => ({
              ...prev,
              lessonPlans: upsertArrayItem(prev.lessonPlans, candidatePlan),
            }));
            options?.onIndexSaveFailed?.('drive_only', warningMsg);
            options?.onError?.(warningMsg, writeCode);
            if (!options?.silent) {
              notify('warning', warningMsg);
            }
            return false;
          }
          throw writeErr;
        }
        setSnapshot(apply);
      } else {
        updateLocal(apply);
      }
      if (!options?.skipRevision) {
        await appendRevision('rpp', cleanRpp.id, cleanRpp.version, summary);
      }
      if (mode === 'cloud' && currentUser) {
        void recordConfirmedCloudWrite({
          userId: currentUser.uid,
          userName: currentUser.fullName,
          schoolId: cleanRpp.schoolId,
          module: 'RPP/RPM',
          entityId: cleanRpp.id,
          collectionName: 'lessonPlans',
          operationType: existingDoc ? 'update' : 'create',
        });
      }
      if (!options?.silent) {
        notify(
          'success',
          savedToDrive
            ? `RPP/RPM "${cleanRpp.title}" berhasil disimpan ke Google Drive sekolah.`
            : candidatePlan.driveSyncStatus === 'pending_drive'
              ? `RPP/RPM "${cleanRpp.title}" tersimpan & masuk antrean Google Drive sekolah.`
              : `RPP/RPM "${cleanRpp.title}" berhasil disimpan.`,
        );
      }
      return true;
    } catch (err) {
      console.error('Gagal menyimpan RPP/RPM:', err);
      const code = extractFirestoreErrorCode(err);
      const message = formatSaveErrorMessage(err, 'Gagal menyimpan RPP/RPM. Silakan coba lagi.');
      if (mode === 'cloud' && currentUser) {
        void recordFailedCloudWrite({
          userId: currentUser.uid,
          userName: currentUser.fullName,
          schoolId: userSchoolId,
          module: 'RPP/RPM',
          entityId: rpp.id,
          collectionName: 'lessonPlans',
          operationType: (snapshot.lessonPlans || []).some((r) => r.id === rpp.id) ? 'update' : 'create',
          error: err,
          payload: rpp as unknown as Record<string, unknown>,
          baseVersion: rpp.version,
          baseUpdatedAt: rpp.updatedAt,
        });
      }
      options?.onError?.(message, code);
      if (!options?.silent) {
        notify('error', message);
      }
      return false;
    }
  };

  const handleSyncRppMetadata = async (syncedPlans: LessonPlan[]) => {
    if (syncedPlans.length === 0) return;
    const syncedById = new Map(syncedPlans.map((p) => [p.id, p]));
    if (mode === 'cloud') {
      for (const plan of syncedPlans) {
        const sanitized = sanitizeLessonPlanForFirestore(plan, {
          fallbackOwnerId: plan.ownerId,
          fallbackSchoolId: plan.schoolId,
          existingDoc: plan,
        });
        try {
          await cloudPutDoc('lessonPlans', stripUndefinedForFirestore(sanitized), OperationType.UPDATE);
        } catch (err) {
          console.warn('Gagal memperbarui metadata Drive RPP di Firestore:', plan.id, err);
        }
      }
    }
    const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
      ...prev,
      lessonPlans: (prev.lessonPlans || []).map((p) => syncedById.get(p.id) || p),
    });
    if (mode === 'cloud') setSnapshot(apply);
    else updateLocal(apply);
  };

  const handleDeleteRpp = async (id: string) => {
    setConfirmState({
      open: true,
      title: 'Hapus RPP Modular?',
      description: 'Dokumen RPP ini akan dihapus permanen. Gunakan fitur Arsip jika ingin menyimpannya.',
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, open: false }));
        const target = (snapshot.lessonPlans || []).find((r) => r.id === id);
        if (target?.driveFileId && getInMemoryDriveAccessToken()) {
          void deleteLessonPlanFromDrive(target.driveFileId).catch(() => {
            // non-fatal Drive cleanup error
          });
        }
        clearDraft(`rpp_${id}`);
        if (mode === 'cloud' && target) {
          try {
            await cloudDeleteDoc('lessonPlans', id);
          } catch (delErr) {
            console.warn('Dokumen RPP belum ada di database cloud atau gagal dihapus:', id, delErr);
          }
        }
        const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
          ...prev,
          lessonPlans: (prev.lessonPlans || []).filter((r) => r.id !== id),
        });
        if (mode === 'cloud') setSnapshot(apply);
        else updateLocal(apply);
        notify('info', 'RPP Modular dihapus.');
      },
    });
  };

  const handleArchiveRpp = async (rpp: LessonPlan) => {
    if (!currentUser) return;
    const now = new Date().toISOString();
    const archivedRpp: LessonPlan = { ...rpp, isArchived: true, updatedAt: now };
    const archiveItem: AdminArchiveItem = {
      id: createSafeId('arc'),
      ownerId: currentUser.uid,
      schoolId: userSchoolId,
      docType: 'rpp',
      docId: rpp.id,
      title: rpp.title,
      academicYear: rpp.academicYear,
      semester: rpp.semester,
      subject: rpp.subject,
      status: rpp.status,
      archivedAt: now,
      snapshotJson: JSON.stringify(rpp).slice(0, 39000),
    };
    const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
      ...prev,
      lessonPlans: upsertArrayItem(prev.lessonPlans, archivedRpp),
      adminArchives: [archiveItem, ...(prev.adminArchives || [])],
    });
    if (mode === 'cloud') {
      await cloudPutDoc('lessonPlans', archivedRpp);
      await cloudPutDoc('adminArchives', archiveItem);
      setSnapshot(apply);
    } else {
      updateLocal(apply);
    }
    await appendRevision('rpp', rpp.id, rpp.version, `Mengarsipkan RPP "${rpp.title}".`);
    notify('success', `RPP "${rpp.title}" dipindahkan ke Arsip.`);
  };

  const handleSaveTemplateFromRpp = async (rpp: LessonPlan) => {
    if (!currentUser) return;
    const now = new Date().toISOString();
    const tpl: DocumentTemplate = {
      id: createSafeId('tpl'),
      ownerId: currentUser.uid,
      schoolId: userSchoolId,
      isOfficial: false,
      docType: 'rpp',
      name: `Template: ${rpp.title}`.slice(0, 150),
      description: `${rpp.subject} · Fase ${rpp.phase} · ${rpp.learningModel || 'Modular'}`,
      contentJson: JSON.stringify(rpp).slice(0, 39000),
      createdAt: now,
      updatedAt: now,
    };
    const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
      ...prev,
      documentTemplates: [tpl, ...(prev.documentTemplates || [])],
    });
    if (mode === 'cloud') {
      await cloudPutDoc('documentTemplates', tpl);
      setSnapshot(apply);
    } else {
      updateLocal(apply);
    }
    notify('success', `Template "${tpl.name}" berhasil disimpan.`);
  };

  const handleSaveSchedule = async (schedule: TeachingSchedule, summary: string) => {
    if (!currentUser || currentUser.role !== 'admin') {
      notify('error', 'Hanya Admin sekolah yang dapat mengelola jadwal pelajaran.');
      return;
    }
    try {
      const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
        ...prev,
        teachingSchedules: upsertArrayItem(prev.teachingSchedules, schedule),
      });
      if (mode === 'cloud') {
        await cloudPutDoc('teachingSchedules', schedule);
        setSnapshot(apply);
      } else {
        updateLocal(apply);
      }
      await appendRevision('jadwal', schedule.id, 1, summary);
      notify('success', `Jadwal "${schedule.title}" berhasil disimpan.`);
    } catch (err) {
      console.error('Gagal menyimpan jadwal:', err);
      notify('error', formatSaveErrorMessage(err, `Gagal menyimpan jadwal "${schedule.title}".`));
    }
  };

  const handleDeleteSchedule = async (id: string) => {
    if (!currentUser || currentUser.role !== 'admin') {
      notify('error', 'Hanya Admin sekolah yang dapat menghapus jadwal pelajaran.');
      return;
    }
    setConfirmState({
      open: true,
      title: 'Hapus Jadwal Pelajaran?',
      description: 'Seluruh slot jam pelajaran dalam jadwal ini akan ikut dihapus.',
      danger: true,
      onConfirm: async () => {
        setConfirmState((s) => ({ ...s, open: false }));
        if (mode === 'cloud') await cloudDeleteDoc('teachingSchedules', id);
        const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
          ...prev,
          teachingSchedules: (prev.teachingSchedules || []).filter((s) => s.id !== id),
        });
        if (mode === 'cloud') setSnapshot(apply);
        else updateLocal(apply);
        notify('info', 'Jadwal pelajaran dihapus.');
      },
    });
  };

  // Multi-Sekolah & Admin Sekolah handlers (Admin Pusat only)
  const handleSaveSchool = async (school: School) => {
    if (!currentUser || !isSuperAdminUser(currentUser)) {
      notify('error', 'Hanya Admin Pusat yang dapat mengelola data sekolah.');
      return;
    }
    try {
      if (mode === 'cloud') {
        await saveCloudSchool(school);
      }
      const apply = (prev: AppDataSnapshot): AppDataSnapshot => {
        const current = prev.schools || [];
        const exists = current.some((s) => s.id === school.id);
        const nextSchools = (exists ? current.map((s) => (s.id === school.id ? school : s)) : [...current, school])
          .sort((a, b) => a.name.localeCompare(b.name, 'id'));
        setPublicSchools(nextSchools);
        saveCachedSchools(nextSchools);
        return { ...prev, schools: nextSchools };
      };
      if (mode === 'cloud') setSnapshot(apply);
      else updateLocal(apply);
      notify('success', `Data sekolah "${school.name}" berhasil disimpan.`);
    } catch (err) {
      notify('error', formatSaveErrorMessage(err, 'Gagal menyimpan data sekolah.'));
    }
  };

  const handleDeleteSchool = async (schoolId: string) => {
    if (!currentUser || !isSuperAdminUser(currentUser)) {
      notify('error', 'Hanya Admin Pusat yang dapat menghapus sekolah.');
      return;
    }
    if (schoolId === DEFAULT_SCHOOL_ID) {
      notify('warning', 'Sekolah utama tidak dapat dihapus.');
      return;
    }
    try {
      if (mode === 'cloud') {
        await deleteCloudSchool(schoolId);
      }
      const apply = (prev: AppDataSnapshot): AppDataSnapshot => {
        const nextSchools = (prev.schools || []).filter((s) => s.id !== schoolId);
        setPublicSchools(nextSchools);
        saveCachedSchools(nextSchools);
        return { ...prev, schools: nextSchools };
      };
      if (mode === 'cloud') setSnapshot(apply);
      else updateLocal(apply);
      notify('info', 'Sekolah berhasil dihapus.');
    } catch (err) {
      notify('error', formatSaveErrorMessage(err, 'Gagal menghapus sekolah.'));
    }
  };

  const handleToggleSchoolAdmin = async (target: UserProfile, makeAdmin: boolean) => {
    if (!currentUser || !isSuperAdminUser(currentUser)) {
      notify('error', 'Hanya Admin Pusat yang dapat menunjuk atau mencabut Admin Sekolah.');
      return;
    }
    const targetSchoolId = resolveSchoolId(target);
    try {
      if (mode === 'cloud') {
        await setSchoolAdminRole({
          targetUid: target.uid,
          schoolId: targetSchoolId,
          makeAdmin,
          schoolName: target.schoolName,
          targetName: target.fullName,
        });
      }
      const now = new Date().toISOString();
      const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
        ...prev,
        users: prev.users.map((u) =>
          u.uid === target.uid
            ? { ...u, role: makeAdmin ? 'admin' : 'guru', status: 'active', updatedAt: now }
            : u,
        ),
        schools: (prev.schools || []).map((s) => {
          if (s.id !== targetSchoolId) return s;
          if (makeAdmin) return { ...s, adminUid: target.uid, adminName: target.fullName, updatedAt: now };
          if (s.adminUid === target.uid) return { ...s, adminUid: '', adminName: '', updatedAt: now };
          return s;
        }),
      });
      if (mode === 'cloud') setSnapshot(apply);
      else updateLocal(apply);
      notify(
        'success',
        makeAdmin
          ? `${target.fullName} resmi ditunjuk sebagai Admin Sekolah (${target.schoolName}).`
          : `Hak Admin Sekolah untuk ${target.fullName} telah dicabut.`,
      );
    } catch (err) {
      notify('error', formatSaveErrorMessage(err, 'Gagal memperbarui status Admin Sekolah.'));
    }
  };

  const handleMoveUserSchool = async (
    target: UserProfile,
    nextSchoolId: string,
    nextSchoolName: string,
    nextLevel: EducationLevel,
  ) => {
    if (!currentUser || !isSuperAdminUser(currentUser)) {
      notify('error', 'Hanya Admin Pusat yang dapat memindahkan sekolah pengguna.');
      return;
    }
    try {
      if (mode === 'cloud') {
        await updateUserSchoolAssignment(target.uid, nextSchoolId, nextSchoolName, nextLevel);
      }
      const now = new Date().toISOString();
      const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
        ...prev,
        users: prev.users.map((u) =>
          u.uid === target.uid
            ? {
                ...u,
                schoolId: nextSchoolId,
                schoolName: nextSchoolName,
                educationLevel: nextLevel,
                updatedAt: now,
              }
            : u,
        ),
      });
      if (mode === 'cloud') setSnapshot(apply);
      else updateLocal(apply);
      notify('success', `${target.fullName} dipindahkan ke ${nextSchoolName}.`);
    } catch (err) {
      notify('error', formatSaveErrorMessage(err, 'Gagal memindahkan sekolah pengguna.'));
    }
  };

  // Official Schedule File handlers (Admin only)
  const handleUploadOfficialScheduleFile = async (params: {
    file: File;
    title: string;
    academicYear: string;
    semester: Semester;
    isPublished: boolean;
  }) => {
    if (!currentUser || currentUser.role !== 'admin') {
      notify('error', 'Hanya Admin sekolah yang dapat mengunggah file jadwal resmi.');
      return;
    }
    try {
      const saved = await uploadAndSaveOfficialScheduleFile({
        ...params,
        user: currentUser,
      });
      const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
        ...prev,
        officialScheduleFiles: [saved, ...(prev.officialScheduleFiles || []).filter((f) => f.id !== saved.id)],
      });
      if (mode === 'cloud') setSnapshot(apply);
      else updateLocal(apply);
      if (saved.storageMode === 'indexeddb') {
        notify(
          'warning',
          `File "${saved.title}" hanya tersimpan lokal karena unggahan cloud gagal (cek koneksi atau ukuran file maksimal 10 MB). Coba unggah ulang agar Guru di perangkat lain dapat mengunduhnya.`,
        );
      } else {
        notify(
          'success',
          saved.isPublished
            ? `File jadwal resmi "${saved.title}" berhasil disimpan di cloud & diterbitkan ke Guru & BK di semua perangkat.`
            : `File jadwal resmi "${saved.title}" disimpan di cloud sebagai Draf.`,
        );
      }
    } catch (err) {
      notify('error', formatSaveErrorMessage(err, 'Gagal mengunggah file jadwal resmi sekolah.'));
    }
  };

  const handleToggleOfficialScheduleFilePublish = async (
    fileDoc: OfficialScheduleFile,
    isPublished: boolean,
  ) => {
    if (!currentUser || currentUser.role !== 'admin') return;
    try {
      const updated =
        mode === 'cloud'
          ? await togglePublishOfficialScheduleFile(fileDoc, isPublished)
          : { ...fileDoc, isPublished, updatedAt: new Date().toISOString() };
      const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
        ...prev,
        officialScheduleFiles: (prev.officialScheduleFiles || []).map((f) =>
          f.id === updated.id ? updated : f,
        ),
      });
      if (mode === 'cloud') setSnapshot(apply);
      else updateLocal(apply);
      notify(
        'success',
        isPublished
          ? `File "${updated.title}" diterbitkan untuk Guru & BK.`
          : `File "${updated.title}" ditarik kembali ke draf.`,
      );
    } catch (err) {
      notify('error', formatSaveErrorMessage(err, 'Gagal mengubah status publikasi file jadwal.'));
    }
  };

  const handleDeleteOfficialScheduleFile = async (fileDoc: OfficialScheduleFile) => {
    if (!currentUser || currentUser.role !== 'admin') return;
    try {
      if (mode === 'cloud') {
        await deleteOfficialScheduleFile(fileDoc);
      }
      const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
        ...prev,
        officialScheduleFiles: (prev.officialScheduleFiles || []).filter((f) => f.id !== fileDoc.id),
      });
      if (mode === 'cloud') setSnapshot(apply);
      else updateLocal(apply);
      notify('info', `File jadwal resmi "${fileDoc.title}" dihapus.`);
    } catch (err) {
      notify('error', formatSaveErrorMessage(err, 'Gagal menghapus file jadwal resmi.'));
    }
  };

  const handleRestoreArchive = async (item: AdminArchiveItem) => {
    if (!currentUser) return;
    const now = new Date().toISOString();
    if (item.docType === 'rpp') {
      const existing = (snapshot.lessonPlans || []).find((r) => r.id === item.docId);
      let restored: LessonPlan | null = null;
      if (existing) {
        restored = { ...existing, isArchived: false, updatedAt: now };
      } else {
        try {
          const parsed = JSON.parse(item.snapshotJson) as LessonPlan;
          restored = {
            ...parsed,
            id: item.docId,
            ownerId: currentUser.uid,
            schoolId: userSchoolId,
            isArchived: false,
            updatedAt: now,
          };
        } catch {
          notify('error', 'Data arsip tidak dapat dibaca untuk dipulihkan.');
          return;
        }
      }
      const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
        ...prev,
        lessonPlans: upsertArrayItem(prev.lessonPlans, restored!),
        adminArchives: (prev.adminArchives || []).filter((a) => a.id !== item.id),
      });
      if (mode === 'cloud') {
        await cloudPutDoc('lessonPlans', restored);
        await cloudDeleteDoc('adminArchives', item.id);
        setSnapshot(apply);
      } else {
        updateLocal(apply);
      }
      notify('success', `Dokumen "${item.title}" berhasil dipulihkan ke RPP Modular.`);
    } else {
      notify('info', 'Pemulihan otomatis saat ini tersedia untuk RPP Modular.');
    }
  };

  const handleDeleteArchive = async (id: string) => {
    if (mode === 'cloud') await cloudDeleteDoc('adminArchives', id);
    const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
      ...prev,
      adminArchives: (prev.adminArchives || []).filter((a) => a.id !== id),
    });
    if (mode === 'cloud') setSnapshot(apply);
    else updateLocal(apply);
    notify('info', 'Item arsip dihapus.');
  };

  const handleUseTemplate = async (tpl: DocumentTemplate) => {
    if (!currentUser || tpl.docType !== 'rpp') return;
    try {
      const parsed = JSON.parse(tpl.contentJson) as LessonPlan;
      const now = new Date().toISOString();
      const copy: LessonPlan = {
        ...parsed,
        id: createSafeId('rpp'),
        ownerId: currentUser.uid,
        schoolId: userSchoolId,
        title: `${parsed.title || tpl.name} (Salinan)`.slice(0, 220),
        status: 'draft',
        isArchived: false,
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      await handleSaveRpp(copy, `Membuat RPP baru dari template "${tpl.name}".`);
    } catch {
      notify('error', 'Template tidak valid.');
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    if (mode === 'cloud') await cloudDeleteDoc('documentTemplates', id);
    const apply = (prev: AppDataSnapshot): AppDataSnapshot => ({
      ...prev,
      documentTemplates: (prev.documentTemplates || []).filter((t) => t.id !== id),
    });
    if (mode === 'cloud') setSnapshot(apply);
    else updateLocal(apply);
    notify('info', 'Template dihapus.');
  };

  const handleResetDemo = () => {
    setConfirmState({
      open: true,
      title: 'Reset Data Demo?',
      description: 'Seluruh perubahan lokal akan dikembalikan ke data awal contoh.',
      danger: true,
      onConfirm: () => {
        setConfirmState((s) => ({ ...s, open: false }));
        const fresh = resetLocalSnapshot();
        const cachedDev = loadCachedDeveloperProfile();
        setSnapshot(
          cachedDev
            ? { ...fresh, settings: mergeSettingsWithPublicDeveloper(fresh.settings, cachedDev) }
            : fresh,
        );
        if (currentUser) {
          const updated = fresh.users.find((u) => u.uid === currentUser.uid) || fresh.users[0];
          setCurrentUser(updated);
        }
        notify('info', 'Data demo dikembalikan ke kondisi awal.');
      },
    });
  };

  if (!authReady && mode === 'none') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600/15 skeleton mx-auto" />
          <p className="text-sm font-medium text-slate-500">Memuat EduLog Pro...</p>
        </div>
      </div>
    );
  }

  // Unauthenticated, Onboarding, or Pending/Suspended Gate
  if (!currentUser || needsOnboarding || currentUser.status !== 'active') {
    return (
      <>
        <LandingAuth
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          registrationMode={snapshot.settings.registrationMode}
          settings={snapshot.settings}
          schools={publicSchools.length > 0 ? publicSchools : snapshot.schools || []}
          heroSlides={heroSlides}
          authLoading={authLoading}
          needsOnboardingEmail={needsOnboarding ? firebaseUser?.email || null : null}
          needsOnboardingName={needsOnboarding ? firebaseUser?.displayName || null : null}
          onGoogleLogin={handleGoogleLogin}
          onCompleteGoogleOnboarding={handleCompleteOnboarding}
          onCancelOnboarding={handleSignOut}
          onEnterDemo={handleEnterDemo}
          onDemoRegister={handleDemoRegister}
          pendingUser={currentUser && currentUser.status !== 'active' ? currentUser : null}
          onSignOut={handleSignOut}
          demoUsers={snapshot.users}
        />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  return (
    <>
      <LayoutShell
        user={currentUser}
        mode={mode === 'cloud' ? 'cloud' : 'demo'}
        online={online}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activeSemester={activeSemester}
        onSemesterChange={handleSemesterChange}
        classes={userClasses}
        selectedClassId={selectedClassId}
        onSelectClassId={setSelectedClassId}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        onQuickAction={(action) => {
          if (action === 'attendance') {
            setActiveTab('attendance');
          } else {
            setActiveTab('journals');
            setAutoOpenJournal(true);
          }
        }}
        onSignOut={handleSignOut}
      >
        {activeTab === 'dashboard' && (
          <DashboardView
            user={currentUser}
            settings={snapshot.settings}
            activeClass={activeClass}
            activeSemester={activeSemester}
            students={classStudents}
            tps={classTps}
            attendanceSheets={classAttendance}
            grades={classGrades}
            journals={classJournals}
            onNavigate={(tab) => {
              if (tab === 'admin') setAdminInitialSection('teachers');
              setActiveTab(tab);
            }}
            onEditDeveloper={() => {
              setAdminInitialSection('settings');
              setActiveTab('admin');
            }}
            onSeedDemo={mode === 'cloud' ? handleSeedCloud : undefined}
            seeding={seedingCloud}
          />
        )}

        <Suspense fallback={<ViewLoadingFallback />}>
        {activeTab === 'classes' && (
          <ClassesStudentsView
            user={currentUser}
            settings={snapshot.settings}
            classes={userClasses}
            masterClasses={snapshot.masterClasses || []}
            masterStudents={snapshot.masterStudents || []}
            selectedClassId={selectedClassId}
            onSelectClassId={setSelectedClassId}
            activeSemester={activeSemester}
            onSemesterChange={handleSemesterChange}
            students={userStudents}
            allTps={userTps}
            onSaveClass={handleSaveClass}
            onSyncMasterStudents={handleSyncMasterStudents}
            onDeleteClass={handleDeleteClass}
            onDuplicateClass={handleDuplicateClass}
            onSaveStudent={handleSaveStudent}
            onBulkImportStudents={handleBulkImportStudents}
            onDeleteStudent={handleDeleteStudent}
            onCopyTpsFromClass={handleCopyTpsFromClass}
            notify={notify}
          />
        )}

        {activeTab === 'attendance' && (
          <AttendanceView
            user={currentUser}
            activeClass={activeClass}
            activeSemester={activeSemester}
            students={classStudents}
            attendanceSheets={classAttendance}
            onSaveAttendance={handleSaveAttendance}
            notify={notify}
          />
        )}

        {activeTab === 'grades' && (
          <GradebookView
            user={currentUser}
            activeClass={activeClass}
            activeSemester={activeSemester}
            students={classStudents}
            tps={classTps}
            grades={classGrades}
            materials={userMaterials}
            onSaveClass={handleSaveClass}
            onSaveTp={handleSaveTp}
            onDeleteTp={handleDeleteTp}
            onSaveMaterial={handleSaveMaterial}
            onDeleteMaterial={handleDeleteMaterial}
            onSaveGrade={handleSaveGrade}
            notify={notify}
          />
        )}

        {activeTab === 'journals' && (
          <JournalsView
            user={currentUser}
            activeClass={activeClass}
            activeSemester={activeSemester}
            tps={classTps}
            journals={classJournals}
            autoOpenNew={autoOpenJournal}
            onAutoOpenHandled={() => setAutoOpenJournal(false)}
            onSaveJournal={handleSaveJournal}
            onDeleteJournal={handleDeleteJournal}
            notify={notify}
          />
        )}

        {activeTab === 'settings' && (
          <LetterheadSettingsView
            user={currentUser}
            mode={mode === 'cloud' ? 'cloud' : 'demo'}
            snapshot={snapshot}
            onSaveProfile={handleSaveProfile}
            onResetDemo={mode === 'demo' ? handleResetDemo : undefined}
            notify={notify}
          />
        )}

        {activeTab === 'administrasi' && (
          <AdministrasiGuruHub
            user={currentUser}
            mode={mode === 'cloud' ? 'cloud' : 'demo'}
            activeClass={activeClass}
            userClasses={userClasses}
            activeSemester={activeSemester}
            onSemesterChange={handleSemesterChange}
            tps={classTps}
            allTps={userTps}
            materials={userMaterials}
            onNavigateToTp={() => setActiveTab('grades')}
            grades={userGrades}
            journals={userJournals}
            schoolCalendars={visibleCalendars}
            calendarAnalyses={visibleAnalyses}
            teacherCalendarEvents={userPersonalEvents}
            effectiveWeeks={userEffectiveWeeks}
            curriculumPlans={userCurriculumPlans}
            tpAtpMappings={userTpAtpMappings}
            lessonPlans={userLessonPlans}
            teachingSchedules={visibleSchedules}
            officialScheduleFiles={visibleOfficialScheduleFiles}
            documentTemplates={visibleTemplates}
            adminArchives={userArchives}
            documentRevisions={visibleRevisions}
            onSaveCalendar={handleSaveCalendar}
            onDeleteCalendar={handleDeleteCalendar}
            onSaveAnalysis={handleSaveCalendarAnalysis}
            onApproveAnalysis={handleApproveCalendarAnalysis}
            onDeleteAnalysis={handleDeleteCalendarAnalysis}
            onSavePersonalEvent={handleSavePersonalEvent}
            onDeletePersonalEvent={handleDeletePersonalEvent}
            onSaveEffectiveWeekPlan={handleSaveEffectiveWeekPlan}
            onSaveCurriculumPlan={handleSaveCurriculumPlan}
            onDeleteCurriculumPlan={handleDeleteCurriculumPlan}
            onSaveTpAtpMapping={handleSaveTpAtpMapping}
            onDeleteTpAtpMapping={handleDeleteTpAtpMapping}
            onSaveTp={handleSaveTp}
            onDeleteTp={handleDeleteTp}
            onSaveMaterial={handleSaveMaterial}
            onDeleteMaterial={handleDeleteMaterial}
            onSaveRpp={handleSaveRpp}
            onDeleteRpp={handleDeleteRpp}
            onArchiveRpp={handleArchiveRpp}
            onSaveTemplateFromRpp={handleSaveTemplateFromRpp}
            onSaveSchedule={handleSaveSchedule}
            onDeleteSchedule={handleDeleteSchedule}
            onUploadOfficialFile={handleUploadOfficialScheduleFile}
            onToggleOfficialFilePublish={handleToggleOfficialScheduleFilePublish}
            onDeleteOfficialFile={handleDeleteOfficialScheduleFile}
            onRestoreArchive={handleRestoreArchive}
            onDeleteArchive={handleDeleteArchive}
            onUseTemplate={handleUseTemplate}
            onDeleteTemplate={handleDeleteTemplate}
            schoolBackupConfig={schoolBackupConfig}
            notify={notify}
          />
        )}

        {activeTab === 'rapot' && currentUser.role !== 'bk' && (
          <RapotView
            user={currentUser}
            activeClass={activeClass}
            activeSemester={activeSemester}
            students={classStudents}
            tps={classTps}
            grades={classGrades}
            notify={notify}
          />
        )}

        {activeTab === 'cetak' && (
          <CetakPusatView
            user={currentUser}
            userClasses={userClasses}
            selectedClassId={selectedClassId}
            students={userStudents}
            tps={userTps}
            materials={userMaterials}
            attendanceSheets={userAttendance}
            grades={userGrades}
            journals={userJournals}
            masterClasses={snapshot.masterClasses || []}
            masterStudents={snapshot.masterStudents || []}
            bkCases={snapshot.bkCases || []}
            schoolCalendars={visibleCalendars}
            effectiveWeeks={userEffectiveWeeks}
            curriculumPlans={userCurriculumPlans}
            tpAtpMappings={userTpAtpMappings}
            lessonPlans={userLessonPlans}
            teachingSchedules={visibleSchedules}
            officialScheduleFiles={visibleOfficialScheduleFiles}
            adminArchives={userArchives}
            allClasses={snapshot.classes || []}
            activeSemester={activeSemester}
            onSemesterChange={handleSemesterChange}
            notify={notify}
          />
        )}

        {activeTab === 'storage_summary' && currentUser.role !== 'bk' && (
          <HybridSummaryView
            user={currentUser}
            mode={mode === 'cloud' ? 'cloud' : 'demo'}
            online={online}
            snapshot={snapshot}
          />
        )}

        {activeTab === 'reset_data' && currentUser.role !== 'bk' && (
          <ResetDataView
            user={currentUser}
            mode={mode === 'cloud' ? 'cloud' : 'demo'}
            snapshot={snapshot}
            onExecuteReset={handleResetTeacherData}
          />
        )}

        {activeTab === 'bk' && (currentUser.role === 'bk' || currentUser.role === 'admin') && (
          <BkView
            user={currentUser}
            snapshot={snapshot}
            activeSemester={activeSemester}
            onSemesterChange={handleSemesterChange}
            onSaveAssignedClasses={(classNames) =>
              handleUpdateBkAssignedClasses(currentUser.uid, classNames)
            }
            onSaveBkCase={handleSaveBkCase}
            onDeleteBkCase={handleDeleteBkCase}
            notify={notify}
          />
        )}

        {activeTab === 'admin' && currentUser.role === 'admin' && (
          <AdminView
            key={adminInitialSection}
            snapshot={snapshot}
            currentUser={currentUser}
            mode={mode === 'cloud' ? 'cloud' : 'demo'}
            online={online}
            initialSection={adminInitialSection}
            onUpdateTeacherStatus={handleUpdateTeacherStatus}
            onUpdateTeacherRole={handleUpdateTeacherRole}
            onDeleteTeacher={handleDeleteTeacher}
            onUpdateBkAssignedClasses={handleUpdateBkAssignedClasses}
            onSaveSchool={handleSaveSchool}
            onDeleteSchool={handleDeleteSchool}
            onToggleSchoolAdmin={handleToggleSchoolAdmin}
            onMoveUserSchool={handleMoveUserSchool}
            onSaveGlobalSettings={handleSaveGlobalSettings}
            heroSlides={heroSlides}
            onSaveHeroSlides={handleSaveHeroSlides}
            onSaveMasterClass={handleSaveMasterClass}
            onDeleteMasterClass={handleDeleteMasterClass}
            onSaveMasterStudent={handleSaveMasterStudent}
            onBulkImportMasterStudents={handleBulkImportMasterStudents}
            onDeleteMasterStudent={handleDeleteMasterStudent}
            onSeedMasterData={mode === 'cloud' ? handleSeedMasterCloud : undefined}
            onExecuteRestore={async (
              archive: ArchivePayload,
              selectedModules: HybridModuleKey[],
              overwriteConflicts: boolean,
            ) => {
              if (currentUser.role !== 'admin') {
                return {
                  ok: false,
                  restoredCount: 0,
                  message: 'Hanya Administrator sekolah yang diizinkan memulihkan data.',
                };
              }
              if (archive.manifest.schoolId !== userSchoolId) {
                return {
                  ok: false,
                  restoredCount: 0,
                  message: `Pemulihan ditolak: ID sekolah arsip (${archive.manifest.schoolId}) berbeda dengan sekolah aktif (${userSchoolId}).`,
                };
              }
              try {
                const safety = await buildConsistentArchiveSnapshot({
                  snapshot,
                  schoolId: userSchoolId,
                  schoolName: currentUser.schoolName || 'SMPN 3 Gangga',
                  actor: currentUser,
                  backupType: 'pre_restore',
                  modules: selectedModules,
                });
                await saveLocalBackupRecord({
                  ...safety.manifest,
                  verificationStatus: 'verified',
                  verificationMessage: 'Snapshot pengaman otomatis sebelum pemulihan data.',
                  verifiedAt: new Date().toISOString(),
                });

                let restoredCount = 0;
                const nextSnap: AppDataSnapshot = { ...snapshot };
                const writableCollections = new Set<string>([
                  'masterClasses',
                  'masterStudents',
                  'classes',
                  'students',
                  'learningMaterials',
                  'curriculumPlans',
                  'tpAtpMappings',
                  'learningObjectives',
                  'schoolCalendars',
                  'teacherCalendarEvents',
                  'effectiveWeeks',
                  'protaPromesConfigs',
                  'lessonPlans',
                  'teachingSchedules',
                  'documentTemplates',
                  'adminArchives',
                  'attendance',
                  'grades',
                  'journals',
                ]);

                for (const modKey of selectedModules) {
                  const incomingList = Array.isArray(archive.data[modKey])
                    ? archive.data[modKey]!
                    : [];
                  if (incomingList.length === 0) continue;

                  const currentRaw = (nextSnap as unknown as Record<string, unknown>)[modKey];
                  const currentList = Array.isArray(currentRaw)
                    ? [...(currentRaw as Array<Record<string, unknown>>)]
                    : [];
                  const byId = new Map<string, Record<string, unknown>>();
                  for (const item of currentList) {
                    const id = String(item.id || item.uid || '');
                    if (id) byId.set(id, item);
                  }

                  const toWrite: Array<Record<string, unknown> & { id: string }> = [];
                  for (const rec of incomingList) {
                    const id = String(rec.id || rec.uid || '');
                    if (!id) continue;
                    const cur = byId.get(id);
                    if (cur && !overwriteConflicts) {
                      const cUpd = typeof cur.updatedAt === 'string' ? cur.updatedAt : '';
                      const bUpd = typeof rec.updatedAt === 'string' ? rec.updatedAt : '';
                      if (cUpd && bUpd && cUpd.localeCompare(bUpd) > 0) continue;
                    }
                    byId.set(id, rec);
                    if (typeof rec.id === 'string') {
                      toWrite.push(rec as Record<string, unknown> & { id: string });
                    }
                  }

                  (nextSnap as unknown as Record<string, unknown>)[modKey] = Array.from(
                    byId.values(),
                  );

                  if (modKey === 'protaPromesConfigs') {
                    for (const rec of toWrite) {
                      applyCloudProtaPromesToLocalCache(rec as unknown as ProtaPromesCloudRecord);
                    }
                  }
                  if (mode === 'cloud' && writableCollections.has(modKey)) {
                    for (let i = 0; i < toWrite.length; i += 5) {
                      const chunk = toWrite.slice(i, i + 5);
                      await Promise.all(
                        chunk.map((item) =>
                          cloudPutDoc(modKey, stripUndefinedForFirestore(item)),
                        ),
                      );
                    }
                  }
                  restoredCount += toWrite.length;
                }

                if (mode === 'cloud') {
                  setSnapshot(nextSnap);
                } else {
                  updateLocal(() => nextSnap);
                }

                const logEntry = {
                  id: createSafeId('hlog'),
                  timestamp: new Date().toISOString(),
                  userId: currentUser.uid,
                  userName: currentUser.fullName,
                  schoolId: userSchoolId,
                  module: 'Pemulihan Backup',
                  entityId: archive.manifest.backupId,
                  operationType: 'restore_backup',
                  storageTarget: (mode === 'cloud' ? 'firebase' : 'indexeddb') as 'firebase' | 'indexeddb',
                  status: 'success' as const,
                  message: `Pemulihan selesai: ${restoredCount} dokumen dari ${selectedModules.length} modul berhasil dipulihkan (cadangan pengaman tersimpan).`,
                };
                await appendHybridActivityLog(logEntry);
                if (mode === 'cloud') void appendCloudSyncLog(logEntry);

                return {
                  ok: true,
                  restoredCount,
                  message: `${restoredCount} dokumen dari ${selectedModules.length} modul berhasil dipulihkan dengan aman. Cadangan pengaman pra-pemulihan tersimpan.`,
                };
              } catch (err) {
                const msg =
                  err instanceof Error
                    ? err.message
                    : 'Pemulihan gagal di tengah proses. Periksa koneksi lalu coba lagi.';
                const errLog = {
                  id: createSafeId('hlog'),
                  timestamp: new Date().toISOString(),
                  userId: currentUser.uid,
                  userName: currentUser.fullName,
                  schoolId: userSchoolId,
                  module: 'Pemulihan Backup',
                  entityId: archive.manifest.backupId,
                  operationType: 'restore_backup',
                  storageTarget: (mode === 'cloud' ? 'firebase' : 'indexeddb') as 'firebase' | 'indexeddb',
                  status: 'error' as const,
                  message: 'Pemulihan backup terhenti sebelum selesai.',
                  errorDetail: msg,
                };
                await appendHybridActivityLog(errLog);
                if (mode === 'cloud') void appendCloudSyncLog(errLog);
                return { ok: false, restoredCount: 0, message: msg };
              }
            }}
            onBackupConfigChanged={setSchoolBackupConfig}
            onSyncRppMetadata={handleSyncRppMetadata}
            notify={notify}
          />
        )}
        </Suspense>
      </LayoutShell>

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        description={confirmState.description}
        danger={confirmState.danger}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((s) => ({ ...s, open: false }))}
      />

      <OfflineIndicator />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <EduLogApp />
    </ErrorBoundary>
  );
}
