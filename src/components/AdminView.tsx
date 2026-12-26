import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Users,
  UserCheck,
  Clock3,
  HeartHandshake,
  Check,
  Ban,
  Save,
  ShieldCheck,
  Plus,
  Pencil,
  Trash2,
  Upload,
  Download,
  Search,
  Database,
  X,
  SlidersHorizontal,
  Code2,
  Image as ImageIcon,
  ArrowLeft,
  ArrowRight,
  Building2,
  ShieldAlert,
} from 'lucide-react';
import { DeveloperCard } from './DeveloperCard';
import { DataSaveView } from './DataSaveView';
import type { ArchivePayload } from '../services/googleDriveBackup';
import { downloadCsvFile, sortStudentsAlphabetically } from '../utils/calculations';
import {
  ADMIN_EMAIL,
  createSafeId,
  DEFAULT_SCHOOL_ID,
  formatDateIndo,
  isImageDataUrl,
  isSafeImageSrc,
  isSafeUrl,
  isSuperAdminUser,
  MAX_DEVELOPER_PHOTO_DATA_URL_LENGTH,
  MAX_HERO_SLIDES,
  MAX_HERO_SLIDE_DATA_URL_LENGTH,
  type AccountStatus,
  type AppDataSnapshot,
  type EducationLevel,
  type Gender,
  type GlobalSettings,
  type HeroSlide,
  type HybridModuleKey,
  type LessonPlan,
  type MasterClass,
  type MasterStudent,
  type RegistrationMode,
  type School,
  type SchoolBackupConfig,
  type Semester,
  type UserProfile,
  type UserRole,
} from '../types/edulog';
import { resolveSchoolId } from '../utils/adminCalc';

interface AdminViewProps {
  snapshot: AppDataSnapshot;
  currentUser: UserProfile;
  mode: 'cloud' | 'demo';
  online?: boolean;
  initialSection?: 'teachers' | 'schools' | 'master' | 'settings' | 'logs' | 'storage';
  onUpdateTeacherStatus: (uid: string, status: AccountStatus) => Promise<void>;
  onUpdateTeacherRole: (uid: string, role: UserRole) => Promise<void>;
  onDeleteTeacher?: (target: UserProfile) => void;
  onUpdateBkAssignedClasses?: (uid: string, classNames: string[]) => Promise<void>;
  onSaveSchool?: (school: School) => Promise<void>;
  onDeleteSchool?: (schoolId: string) => Promise<void>;
  onToggleSchoolAdmin?: (target: UserProfile, makeAdmin: boolean) => Promise<void>;
  onMoveUserSchool?: (
    target: UserProfile,
    schoolId: string,
    schoolName: string,
    educationLevel: EducationLevel,
  ) => Promise<void>;
  onSaveGlobalSettings: (settings: GlobalSettings) => Promise<void>;
  heroSlides: HeroSlide[];
  onSaveHeroSlides: (slides: HeroSlide[]) => Promise<void>;
  onSaveMasterClass: (mc: MasterClass) => Promise<void>;
  onDeleteMasterClass: (id: string) => Promise<void>;
  onSaveMasterStudent: (ms: MasterStudent) => Promise<void>;
  onBulkImportMasterStudents: (list: MasterStudent[]) => Promise<void>;
  onDeleteMasterStudent: (id: string) => Promise<void>;
  onSeedMasterData?: () => Promise<void>;
  onExecuteRestore?: (
    archive: ArchivePayload,
    selectedModules: HybridModuleKey[],
    overwriteConflicts: boolean,
  ) => Promise<{ ok: boolean; restoredCount: number; message: string }>;
  onBackupConfigChanged?: (cfg: SchoolBackupConfig) => void;
  onSyncRppMetadata?: (syncedPlans: LessonPlan[]) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

export function AdminView({
  snapshot,
  currentUser,
  mode,
  online = true,
  initialSection = 'teachers',
  onUpdateTeacherStatus,
  onUpdateTeacherRole,
  onDeleteTeacher,
  onUpdateBkAssignedClasses,
  onSaveSchool,
  onDeleteSchool,
  onToggleSchoolAdmin,
  onMoveUserSchool,
  onSaveGlobalSettings,
  heroSlides,
  onSaveHeroSlides,
  onSaveMasterClass,
  onDeleteMasterClass,
  onSaveMasterStudent,
  onBulkImportMasterStudents,
  onDeleteMasterStudent,
  onSeedMasterData,
  onExecuteRestore,
  onBackupConfigChanged,
  onSyncRppMetadata,
  notify,
}: AdminViewProps) {
  const isSuperAdmin = isSuperAdminUser(currentUser);
  const currentSchoolId = resolveSchoolId(currentUser);
  const [section, setSection] = useState<'teachers' | 'schools' | 'master' | 'settings' | 'logs' | 'storage'>(
    !isSuperAdmin && initialSection === 'schools' ? 'teachers' : initialSection,
  );
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [schoolFilter, setSchoolFilter] = useState<string>('ALL');

  // Schools CRUD state (Admin Pusat only)
  const schoolsList = useMemo(() => snapshot.schools || [], [snapshot.schools]);
  const [schoolModalOpen, setSchoolModalOpen] = useState(false);
  const [editingSchool, setEditingSchool] = useState<School | null>(null);
  const [schName, setSchName] = useState('');
  const [schNpsn, setSchNpsn] = useState('');
  const [schLevel, setSchLevel] = useState<EducationLevel>('SMP');
  const [schCity, setSchCity] = useState('');
  const [schAddress, setSchAddress] = useState('');
  const [schStatus, setSchStatus] = useState<'active' | 'inactive'>('active');
  const [savingSchool, setSavingSchool] = useState(false);
  const [confirmDeleteSchoolId, setConfirmDeleteSchoolId] = useState<string | null>(null);

  useEffect(() => {
    setSection(!isSuperAdmin && initialSection === 'schools' ? 'teachers' : initialSection);
  }, [initialSection, isSuperAdmin]);

  // Global Settings state
  const [regMode, setRegMode] = useState<RegistrationMode>(snapshot.settings.registrationMode);
  const [defF, setDefF] = useState(snapshot.settings.defaultFormativeWeight);
  const [defS, setDefS] = useState(snapshot.settings.defaultSummativeWeight);
  const [defKktp, setDefKktp] = useState(snapshot.settings.defaultKktp);
  const [announcement, setAnnouncement] = useState(snapshot.settings.announcement);
  const [defAgency, setDefAgency] = useState(snapshot.settings.defaultAgencyName);
  const [defSchool, setDefSchool] = useState(snapshot.settings.defaultSchoolName);
  const [defAddr, setDefAddr] = useState(snapshot.settings.defaultAddress);

  // Developer Profile fields (editable by Admin, displayed on main page)
  const [devName, setDevName] = useState(snapshot.settings.developerName ?? 'Indra Kusuma, M.Pd.');
  const [devRole, setDevRole] = useState(
    snapshot.settings.developerRole ?? 'Guru & Pengembang Aplikasi',
  );
  const [devSchool, setDevSchool] = useState(
    snapshot.settings.developerSchool ?? snapshot.settings.defaultSchoolName,
  );
  const [devEmail, setDevEmail] = useState(snapshot.settings.developerEmail ?? '');
  const [devPhone, setDevPhone] = useState(snapshot.settings.developerPhone ?? '');
  const [devWebsite, setDevWebsite] = useState(snapshot.settings.developerWebsite ?? '');
  const [devBio, setDevBio] = useState(
    snapshot.settings.developerBio ??
      'Berdedikasi menghadirkan perangkat administrasi pendidikan digital yang praktis, rapi, dan ramah digunakan oleh guru di seluruh Indonesia.',
  );
  const [devPhotoUrl, setDevPhotoUrl] = useState(snapshot.settings.developerPhotoUrl ?? '');
  const [devPhotoFailedUrl, setDevPhotoFailedUrl] = useState<string | null>(null);
  const [uploadingDevPhoto, setUploadingDevPhoto] = useState(false);

  // School Hero Slideshow state
  const [draftSlides, setDraftSlides] = useState<HeroSlide[]>(() => heroSlides);
  const [slidesDirty, setSlidesDirty] = useState(false);
  const [uploadingSlides, setUploadingSlides] = useState(false);
  const [savingSlides, setSavingSlides] = useState(false);

  // Sync form fields if cloud settings finish loading after AdminView mounts
  useEffect(() => {
    setRegMode(snapshot.settings.registrationMode);
    setDefF(snapshot.settings.defaultFormativeWeight);
    setDefS(snapshot.settings.defaultSummativeWeight);
    setDefKktp(snapshot.settings.defaultKktp);
    setAnnouncement(snapshot.settings.announcement);
    setDefAgency(snapshot.settings.defaultAgencyName);
    setDefSchool(snapshot.settings.defaultSchoolName);
    setDefAddr(snapshot.settings.defaultAddress);
    setDevName(snapshot.settings.developerName ?? 'Indra Kusuma, M.Pd.');
    setDevRole(snapshot.settings.developerRole ?? 'Guru & Pengembang Aplikasi');
    setDevSchool(snapshot.settings.developerSchool ?? snapshot.settings.defaultSchoolName);
    setDevEmail(snapshot.settings.developerEmail ?? '');
    setDevPhone(snapshot.settings.developerPhone ?? '');
    setDevWebsite(snapshot.settings.developerWebsite ?? '');
    setDevBio(
      snapshot.settings.developerBio ??
        'Berdedikasi menghadirkan perangkat administrasi pendidikan digital yang praktis, rapi, dan ramah digunakan oleh guru di seluruh Indonesia.',
    );
    setDevPhotoUrl(snapshot.settings.developerPhotoUrl ?? '');
    setDevPhotoFailedUrl(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot.settings.updatedAt]);

  useEffect(() => {
    if (!slidesDirty) {
      setDraftSlides(heroSlides);
    }
  }, [heroSlides, slidesDirty]);

  // Master Data state
  const masterClasses = snapshot.masterClasses || [];
  const masterStudents = snapshot.masterStudents || [];
  const [selectedMasterClassId, setSelectedMasterClassId] = useState<string>(
    masterClasses[0]?.id || '',
  );
  const [masterSearch, setMasterSearch] = useState('');
  const [masterGender, setMasterGender] = useState<'ALL' | Gender>('ALL');
  const [mcModalOpen, setMcModalOpen] = useState(false);
  const [editingMc, setEditingMc] = useState<MasterClass | null>(null);
  const [msModalOpen, setMsModalOpen] = useState(false);
  const [editingMs, setEditingMs] = useState<MasterStudent | null>(null);
  const [seedingMaster, setSeedingMaster] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Master Class form
  const [mcName, setMcName] = useState('');
  const [mcYear, setMcYear] = useState('2026/2027');
  const [mcSemester, setMcSemester] = useState<Semester>('Ganjil');
  const [mcLevel, setMcLevel] = useState<EducationLevel>(currentUser.educationLevel || 'SMP');
  const [mcHomeroom, setMcHomeroom] = useState('');

  // Master Student form
  const [msNis, setMsNis] = useState('');
  const [msName, setMsName] = useState('');
  const [msGender, setMsGender] = useState<Gender>('L');
  const [msActive, setMsActive] = useState(true);

  // Admin BK class assignment modal
  const [assignTargetUser, setAssignTargetUser] = useState<UserProfile | null>(null);
  const [assignDraft, setAssignDraft] = useState<string[]>([]);
  const [savingAssign, setSavingAssign] = useState(false);

  const allSchoolClassNames = useMemo(() => {
    const map = new Map<string, string>();
    masterClasses.forEach((mc) => {
      const name = mc.name.trim();
      if (name) map.set(name.toLowerCase(), name);
    });
    snapshot.classes.forEach((cls) => {
      const name = cls.name.trim();
      if (name && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), name);
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      a.localeCompare(b, 'id', { sensitivity: 'base', numeric: true }),
    );
  }, [masterClasses, snapshot.classes]);

  const openAssignBkModal = (u: UserProfile) => {
    setAssignTargetUser(u);
    setAssignDraft([...(u.assignedClassNames || [])]);
  };

  const toggleAdminBkClass = (name: string) => {
    const norm = name.trim().toLowerCase();
    setAssignDraft((prev) =>
      prev.some((p) => p.trim().toLowerCase() === norm)
        ? prev.filter((p) => p.trim().toLowerCase() !== norm)
        : [...prev, name.trim()],
    );
  };

  const submitAdminBkAssign = async (e: FormEvent) => {
    e.preventDefault();
    if (!assignTargetUser || !onUpdateBkAssignedClasses) return;
    setSavingAssign(true);
    try {
      const cleaned = Array.from(
        new Map(assignDraft.map((n) => [n.trim().toLowerCase(), n.trim()])).values(),
      )
        .sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base', numeric: true }))
        .slice(0, 50);
      await onUpdateBkAssignedClasses(assignTargetUser.uid, cleaned);
      setAssignTargetUser(null);
    } finally {
      setSavingAssign(false);
    }
  };

  const scopedUsers = useMemo(
    () =>
      isSuperAdmin
        ? snapshot.users
        : snapshot.users.filter((u) => resolveSchoolId(u) === currentSchoolId),
    [snapshot.users, isSuperAdmin, currentSchoolId],
  );

  const activeCount = scopedUsers.filter((u) => u.status === 'active').length;
  const pendingCount = scopedUsers.filter((u) => u.status === 'pending').length;
  const bkUsers = scopedUsers.filter((u) => u.role === 'bk');
  const bkActiveCount = bkUsers.filter((u) => u.status === 'active').length;
  const bkPendingCount = bkUsers.filter((u) => u.status === 'pending').length;

  const filteredUsers = useMemo(
    () =>
      scopedUsers.filter((u) => {
        if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
        if (isSuperAdmin && schoolFilter !== 'ALL' && resolveSchoolId(u) !== schoolFilter) {
          return false;
        }
        return true;
      }),
    [scopedUsers, roleFilter, isSuperAdmin, schoolFilter],
  );

  const openAddSchoolModal = () => {
    setEditingSchool(null);
    setSchName('');
    setSchNpsn('');
    setSchLevel('SMP');
    setSchCity('');
    setSchAddress('');
    setSchStatus('active');
    setSchoolModalOpen(true);
  };

  const openEditSchoolModal = (sch: School) => {
    setEditingSchool(sch);
    setSchName(sch.name);
    setSchNpsn(sch.npsn || '');
    setSchLevel(sch.educationLevel);
    setSchCity(sch.city || '');
    setSchAddress(sch.address || '');
    setSchStatus(sch.status);
    setSchoolModalOpen(true);
  };

  const handleSubmitSchool = async (e: FormEvent) => {
    e.preventDefault();
    if (!onSaveSchool) return;
    if (!schName.trim()) {
      notify('warning', 'Nama sekolah wajib diisi.');
      return;
    }
    setSavingSchool(true);
    try {
      const now = new Date().toISOString();
      const payload: School = editingSchool
        ? {
            ...editingSchool,
            name: schName.trim(),
            npsn: schNpsn.trim(),
            educationLevel: schLevel,
            city: schCity.trim(),
            address: schAddress.trim(),
            status: schStatus,
            updatedAt: now,
          }
        : {
            id: createSafeId('sch'),
            name: schName.trim(),
            npsn: schNpsn.trim(),
            educationLevel: schLevel,
            city: schCity.trim(),
            address: schAddress.trim(),
            status: schStatus,
            createdAt: now,
            updatedAt: now,
          };
      await onSaveSchool(payload);
      setSchoolModalOpen(false);
    } finally {
      setSavingSchool(false);
    }
  };

  const resolvedMasterClassId =
    masterClasses.some((mc) => mc.id === selectedMasterClassId)
      ? selectedMasterClassId
      : masterClasses[0]?.id || '';
  const activeMasterClass = masterClasses.find((mc) => mc.id === resolvedMasterClassId) || null;

  const filteredMasterStudents = useMemo(() => {
    const q = masterSearch.trim().toLowerCase();
    return sortStudentsAlphabetically(
      masterStudents
        .filter((s) => s.masterClassId === resolvedMasterClassId)
        .filter((s) => masterGender === 'ALL' || s.gender === masterGender)
        .filter((s) => !q || s.name.toLowerCase().includes(q) || s.nis.toLowerCase().includes(q)),
    );
  }, [masterStudents, resolvedMasterClassId, masterSearch, masterGender]);

  const handleDevPhotoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      notify('error', 'Format foto harus JPG, PNG, atau WebP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      notify('error', 'Ukuran berkas foto maksimal 5 MB.');
      return;
    }

    setUploadingDevPhoto(true);
    const reader = new FileReader();
    reader.onerror = () => {
      setUploadingDevPhoto(false);
      notify('error', 'Gagal membaca berkas foto. Silakan coba lagi.');
    };
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => {
        setUploadingDevPhoto(false);
        notify('error', 'Berkas gambar tidak dapat dimuat atau rusak.');
      };
      img.onload = () => {
        try {
          const maxSize = 256;
          const scale = Math.min(maxSize / img.width, maxSize / img.height, 1);
          const targetW = Math.max(1, Math.round(img.width * scale));
          const targetH = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            setUploadingDevPhoto(false);
            notify('error', 'Peramban tidak mendukung kompresi gambar.');
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);

          let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          if (dataUrl.length > MAX_DEVELOPER_PHOTO_DATA_URL_LENGTH) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.65);
          }
          if (dataUrl.length > MAX_DEVELOPER_PHOTO_DATA_URL_LENGTH) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.45);
          }
          if (dataUrl.length > MAX_DEVELOPER_PHOTO_DATA_URL_LENGTH) {
            setUploadingDevPhoto(false);
            notify('error', 'Ukuran foto hasil kompresi terlalu besar. Gunakan foto lain.');
            return;
          }
          setDevPhotoUrl(dataUrl);
          setDevPhotoFailedUrl(null);
          const approxKb = Math.max(1, Math.round((dataUrl.length * 0.75) / 1024));
          notify(
            'success',
            `Foto pengembang dimuat (~${approxKb} KB). Klik Simpan untuk menerapkan.`,
          );
        } finally {
          setUploadingDevPhoto(false);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const compressHeroImageFile = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca berkas foto.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Berkas gambar rusak atau tidak didukung.'));
        img.onload = () => {
          const encodeWithSize = (maxW: number, maxH: number, qualities: number[]): string | null => {
            const scale = Math.min(maxW / img.width, maxH / img.height, 1);
            const targetW = Math.max(1, Math.round(img.width * scale));
            const targetH = Math.max(1, Math.round(img.height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            if (!ctx) return null;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.drawImage(img, 0, 0, targetW, targetH);
            for (const q of qualities) {
              const out = canvas.toDataURL('image/jpeg', q);
              if (out.length <= MAX_HERO_SLIDE_DATA_URL_LENGTH) return out;
            }
            return null;
          };

          const result =
            encodeWithSize(880, 660, [0.74, 0.58, 0.45]) ??
            encodeWithSize(640, 480, [0.6, 0.45]);
          if (!result) {
            reject(new Error('Ukuran foto terlalu besar setelah dikompresi.'));
            return;
          }
          resolve(result);
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });

  const handleHeroSlidesUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (fileList.length === 0) return;

    const remainingSlots = MAX_HERO_SLIDES - draftSlides.length;
    if (remainingSlots <= 0) {
      notify('warning', `Maksimal ${MAX_HERO_SLIDES} foto slide. Hapus salah satu foto terlebih dahulu.`);
      return;
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    const selected = fileList.slice(0, remainingSlots);
    if (fileList.length > remainingSlots) {
      notify(
        'info',
        `Hanya ${remainingSlots} foto pertama yang diproses (maksimal ${MAX_HERO_SLIDES} foto).`,
      );
    }

    setUploadingSlides(true);
    try {
      const added: HeroSlide[] = [];
      let skipped = 0;
      for (const file of selected) {
        if (!allowedTypes.includes(file.type) || file.size > 5 * 1024 * 1024) {
          skipped += 1;
          continue;
        }
        try {
          const dataUrl = await compressHeroImageFile(file);
          added.push({
            id: createSafeId('slide'),
            imageDataUrl: dataUrl,
            caption: '',
          });
        } catch {
          skipped += 1;
        }
      }
      if (added.length > 0) {
        setDraftSlides((prev) => [...prev, ...added].slice(0, MAX_HERO_SLIDES));
        setSlidesDirty(true);
        notify(
          'success',
          `${added.length} foto berhasil dikompresi & ditambahkan. Klik Simpan Foto Slide untuk menerapkan.`,
        );
      }
      if (skipped > 0) {
        notify('warning', `${skipped} berkas dilewati (format harus JPG/PNG/WebP, maks. 5 MB).`);
      }
    } finally {
      setUploadingSlides(false);
    }
  };

  const handleMoveSlide = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draftSlides.length) return;
    setDraftSlides((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
    setSlidesDirty(true);
  };

  const handleSaveSlidesClick = async () => {
    setSavingSlides(true);
    try {
      await onSaveHeroSlides(draftSlides);
      setSlidesDirty(false);
    } finally {
      setSavingSlides(false);
    }
  };

  const totalSlidesKb = Math.round(
    draftSlides.reduce((sum, s) => sum + (s.imageDataUrl.length * 0.75) / 1024, 0),
  );

  const devInitials = (devName.trim() || 'IK')
    .replace(/,.*$/, '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  const submitSettings = async (e: FormEvent) => {
    e.preventDefault();
    const cleanedPhoto = devPhotoUrl.trim();
    if (cleanedPhoto) {
      if (isImageDataUrl(cleanedPhoto)) {
        if (!isSafeImageSrc(cleanedPhoto)) {
          notify('warning', 'Foto unggahan tidak valid atau melebihi batas ukuran.');
          return;
        }
      } else if (!isSafeUrl(cleanedPhoto) || cleanedPhoto.length > 500) {
        notify('warning', 'URL foto harus diawali https:// atau http:// (maks. 500 karakter).');
        return;
      }
    }

    await onSaveGlobalSettings({
      registrationMode: regMode,
      defaultFormativeWeight: Number(defF) || 40,
      defaultSummativeWeight: Number(defS) || 60,
      defaultKktp: Number(defKktp) || 75,
      announcement: announcement.trim().slice(0, 1000),
      defaultAgencyName: defAgency.trim().slice(0, 200),
      defaultSchoolName: defSchool.trim().slice(0, 200),
      defaultAddress: defAddr.trim().slice(0, 300),
      developerName: devName.trim().slice(0, 120),
      developerRole: devRole.trim().slice(0, 120),
      developerSchool: devSchool.trim().slice(0, 160),
      developerEmail: devEmail.trim().slice(0, 254),
      developerPhone: devPhone.trim().slice(0, 40),
      developerWebsite: devWebsite.trim().slice(0, 300),
      developerBio: devBio.trim().slice(0, 600),
      developerPhotoUrl: cleanedPhoto,
      updatedAt: new Date().toISOString(),
    });
  };

  const openAddMc = () => {
    setEditingMc(null);
    setMcName('');
    setMcYear('2026/2027');
    setMcSemester('Ganjil');
    setMcLevel(currentUser.educationLevel || 'SMP');
    setMcHomeroom('');
    setMcModalOpen(true);
  };

  const openEditMc = (mc: MasterClass) => {
    setEditingMc(mc);
    setMcName(mc.name);
    setMcYear(mc.academicYear);
    setMcSemester(mc.semester);
    setMcLevel(mc.educationLevel);
    setMcHomeroom(mc.homeroomTeacher || '');
    setMcModalOpen(true);
  };

  const submitMc = async (e: FormEvent) => {
    e.preventDefault();
    if (!mcName.trim()) {
      notify('warning', 'Nama kelas master wajib diisi.');
      return;
    }
    const now = new Date().toISOString();
    const payload: MasterClass = editingMc
      ? {
          ...editingMc,
          name: mcName.trim(),
          academicYear: mcYear.trim() || '2026/2027',
          semester: mcSemester,
          educationLevel: mcLevel,
          homeroomTeacher: mcHomeroom.trim(),
          updatedAt: now,
        }
      : {
          id: createSafeId('mcls'),
          name: mcName.trim(),
          academicYear: mcYear.trim() || '2026/2027',
          semester: mcSemester,
          educationLevel: mcLevel,
          homeroomTeacher: mcHomeroom.trim(),
          createdAt: now,
          updatedAt: now,
        };
    await onSaveMasterClass(payload);
    setSelectedMasterClassId(payload.id);
    setMcModalOpen(false);
  };

  const openAddMs = () => {
    if (!activeMasterClass) {
      notify('warning', 'Buat atau pilih kelas master terlebih dahulu.');
      return;
    }
    setEditingMs(null);
    setMsNis('');
    setMsName('');
    setMsGender('L');
    setMsActive(true);
    setMsModalOpen(true);
  };

  const openEditMs = (ms: MasterStudent) => {
    setEditingMs(ms);
    setMsNis(ms.nis);
    setMsName(ms.name);
    setMsGender(ms.gender);
    setMsActive(ms.active);
    setMsModalOpen(true);
  };

  const submitMs = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeMasterClass || !msNis.trim() || !msName.trim()) {
      notify('warning', 'NIS/NISN dan nama siswa wajib diisi.');
      return;
    }
    const now = new Date().toISOString();
    const payload: MasterStudent = editingMs
      ? {
          ...editingMs,
          nis: msNis.trim(),
          name: msName.trim(),
          gender: msGender,
          active: msActive,
          updatedAt: now,
        }
      : {
          id: createSafeId('mstu'),
          masterClassId: activeMasterClass.id,
          nis: msNis.trim(),
          name: msName.trim(),
          gender: msGender,
          active: msActive,
          createdAt: now,
          updatedAt: now,
        };
    await onSaveMasterStudent(payload);
    setMsModalOpen(false);
  };

  const handleExportMasterCsv = () => {
    if (!activeMasterClass) return;
    downloadCsvFile(
      `master_siswa_${activeMasterClass.name.replace(/\s+/g, '_')}.csv`,
      ['NIS', 'Nama Lengkap', 'L/P', 'Status'],
      filteredMasterStudents.map((s) => [s.nis, s.name, s.gender, s.active ? 'Aktif' : 'Nonaktif']),
    );
    notify('success', `Data master kelas ${activeMasterClass.name} diekspor ke CSV.`);
  };

  const handleImportMasterCsv = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeMasterClass) return;
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const now = new Date().toISOString();
    const imported: MasterStudent[] = [];
    lines.forEach((line, idx) => {
      const cols = line.split(/[,;]/).map((c) => c.replace(/^"|"$/g, '').trim());
      if (idx === 0 && cols[0]?.toLowerCase().includes('nis')) return;
      const nis = cols[0];
      const name = cols[1];
      const genderRaw = (cols[2] || 'L').toUpperCase();
      if (!nis || !name) return;
      imported.push({
        id: createSafeId(`mstu_${idx}`),
        masterClassId: activeMasterClass.id,
        nis: nis.slice(0, 40),
        name: name.slice(0, 120),
        gender: genderRaw === 'P' ? 'P' : 'L',
        active: true,
        createdAt: now,
        updatedAt: now,
      });
    });

    if (imported.length === 0) {
      notify('error', 'Format CSV tidak valid. Gunakan kolom: NIS,Nama Lengkap,L/P');
    } else {
      await onBulkImportMasterStudents(imported);
    }
    e.target.value = '';
  };

  const handleSeedMaster = async () => {
    if (!onSeedMasterData) return;
    setSeedingMaster(true);
    try {
      await onSeedMasterData();
    } finally {
      setSeedingMaster(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Colorful Admin KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Total Akun',
            val: snapshot.users.length,
            sub: `${activeCount} aktif`,
            icon: Users,
            cardClass:
              'bg-gradient-to-br from-indigo-50 via-white to-violet-50/80 dark:from-indigo-950/55 dark:via-slate-900 dark:to-violet-950/30 border-indigo-200/80 dark:border-indigo-800/60',
            iconBg: 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white',
            valueColor: 'text-indigo-950 dark:text-indigo-100',
          },
          {
            label: 'Akun Guru BK',
            val: bkUsers.length,
            sub: `${bkActiveCount} aktif · ${bkPendingCount} pending`,
            icon: HeartHandshake,
            cardClass:
              'bg-gradient-to-br from-rose-50 via-white to-pink-50/80 dark:from-rose-950/55 dark:via-slate-900 dark:to-pink-950/30 border-rose-200/80 dark:border-rose-800/60',
            iconBg: 'bg-gradient-to-br from-rose-500 to-pink-600 text-white',
            valueColor: 'text-rose-950 dark:text-rose-100',
          },
          {
            label: 'Menunggu Approval',
            val: pendingCount,
            sub: 'Guru & BK pending',
            icon: Clock3,
            cardClass:
              'bg-gradient-to-br from-amber-50 via-white to-orange-50/80 dark:from-amber-950/55 dark:via-slate-900 dark:to-orange-950/30 border-amber-200/80 dark:border-amber-800/60',
            iconBg: 'bg-gradient-to-br from-amber-500 to-orange-500 text-white',
            valueColor: 'text-amber-950 dark:text-amber-100',
          },
          {
            label: 'Data Master Siswa',
            val: masterStudents.length,
            sub: `${masterClasses.length} kelas master`,
            icon: Database,
            cardClass:
              'bg-gradient-to-br from-sky-50 via-white to-cyan-50/80 dark:from-sky-950/55 dark:via-slate-900 dark:to-cyan-950/30 border-sky-200/80 dark:border-sky-800/60',
            iconBg: 'bg-gradient-to-br from-sky-500 to-cyan-600 text-white',
            valueColor: 'text-sky-950 dark:text-sky-100',
          },
        ].map((k) => {
          const Icon = k.icon;
          return (
            <div
              key={k.label}
              className={`border rounded-2xl p-4 sm:p-5 space-y-2 transition-transform hover:-translate-y-0.5 ${k.cardClass}`}
            >
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 font-semibold">
                <span>{k.label}</span>
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-sm ${k.iconBg}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className={`font-display text-2xl sm:text-3xl font-extrabold tabular-nums ${k.valueColor}`}>
                {k.val}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                {k.sub}
              </div>
            </div>
          );
        })}
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl w-fit max-w-full overflow-x-auto">
        {(
          [
            ...(isSuperAdmin
              ? ([{ id: 'schools', label: `Sekolah (${schoolsList.length})` }] as const)
              : []),
            { id: 'teachers', label: 'Manajemen Guru & BK' },
            { id: 'master', label: `Data Master Siswa (${masterClasses.length})` },
            { id: 'storage', label: 'Simpan Data & Drive' },
            ...(isSuperAdmin ? ([{ id: 'settings', label: 'Pengaturan Global' }] as const) : []),
            ...(isSuperAdmin
              ? ([{ id: 'logs', label: `Audit Log (${snapshot.auditLogs.length})` }] as const)
              : []),
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setSection(tab.id)}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              section === tab.id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {section === 'schools' && isSuperAdmin && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Manajemen Sekolah &amp; Admin Sekolah
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Khusus <strong>Admin Pusat</strong>. Tambahkan sekolah agar pengguna dapat memilih sekolah saat pendaftaran pertama kali. Setiap sekolah terisolasi sehingga data antar sekolah tidak saling terlihat.
              </p>
            </div>
            {onSaveSchool && (
              <button
                type="button"
                onClick={openAddSchoolModal}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                Tambah Sekolah
              </button>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 font-semibold text-left">
                  <tr>
                    <th className="py-3 px-5">Nama Sekolah</th>
                    <th className="py-3 px-4">Jenjang / NPSN</th>
                    <th className="py-3 px-4">Admin Sekolah</th>
                    <th className="py-3 px-4 text-center">Pengguna</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {schoolsList.map((sch) => {
                    const schoolUsers = snapshot.users.filter((u) => resolveSchoolId(u) === sch.id);
                    const admins = schoolUsers.filter((u) => u.role === 'admin');
                    const isDefault = sch.id === DEFAULT_SCHOOL_ID;
                    const confirmingDel = confirmDeleteSchoolId === sch.id;
                    return (
                      <tr key={sch.id}>
                        <td className="py-3.5 px-5">
                          <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                            {sch.name}
                            {isDefault && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                Utama
                              </span>
                            )}
                          </div>
                          {(sch.city || sch.address) && (
                            <div className="text-xs text-slate-500">
                              {[sch.city, sch.address].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {sch.educationLevel}
                          </div>
                          <div className="text-slate-500 font-mono">
                            {sch.npsn || '-'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          {admins.length > 0 ? (
                            <div className="space-y-0.5">
                              {admins.map((a) => (
                                <div key={a.uid}>
                                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                                    {a.fullName}
                                  </span>
                                  <span className="text-slate-500 block">{a.email}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400 italic">
                              Belum ditunjuk (atur di tab Manajemen Guru &amp; BK)
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center text-xs font-bold tabular-nums">
                          {schoolUsers.length} akun
                        </td>
                        <td className="py-3.5 px-4 text-xs font-bold">
                          <span
                            className={
                              sch.status === 'active'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-500'
                            }
                          >
                            {sch.status === 'active' ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditSchoolModal(sch)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" /> Edit
                            </button>
                            {onSaveSchool && (
                              <button
                                type="button"
                                onClick={() =>
                                  onSaveSchool({
                                    ...sch,
                                    status: sch.status === 'active' ? 'inactive' : 'active',
                                    updatedAt: new Date().toISOString(),
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                {sch.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'}
                              </button>
                            )}
                            {onDeleteSchool && !isDefault && (
                              confirmingDel ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await onDeleteSchool(sch.id);
                                      setConfirmDeleteSchoolId(null);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                                  >
                                    Ya, Hapus
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteSchoolId(null)}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteSchoolId(sch.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" /> Hapus
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {schoolsList.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                        Belum ada data sekolah. Klik <strong>Tambah Sekolah</strong> untuk mendaftarkan sekolah pertama.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Modal Tambah / Edit Sekolah */}
          {schoolModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]">
              <form
                onSubmit={handleSubmitSchool}
                className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <h3 className="font-display font-bold text-base">
                    {editingSchool ? 'Edit Data Sekolah' : 'Tambah Sekolah Baru'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSchoolModalOpen(false)}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-5 space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Nama Sekolah</label>
                    <input
                      value={schName}
                      onChange={(e) => setSchName(e.target.value)}
                      placeholder="Contoh: SMP Negeri 1 Mataram"
                      required
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold mb-1">Jenjang</label>
                      <select
                        value={schLevel}
                        onChange={(e) => setSchLevel(e.target.value as EducationLevel)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                      >
                        <option value="SD">SD</option>
                        <option value="SMP">SMP</option>
                        <option value="SMA">SMA</option>
                        <option value="SMK">SMK</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">NPSN (Opsional)</label>
                      <input
                        value={schNpsn}
                        onChange={(e) => setSchNpsn(e.target.value)}
                        placeholder="5020xxxx"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold mb-1">Kabupaten / Kota</label>
                      <input
                        value={schCity}
                        onChange={(e) => setSchCity(e.target.value)}
                        placeholder="Lombok Utara"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Status</label>
                      <select
                        value={schStatus}
                        onChange={(e) => setSchStatus(e.target.value as 'active' | 'inactive')}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                      >
                        <option value="active">Aktif (Muncul di pendaftaran)</option>
                        <option value="inactive">Nonaktif</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Alamat (Opsional)</label>
                    <input
                      value={schAddress}
                      onChange={(e) => setSchAddress(e.target.value)}
                      placeholder="Jalan / Desa / Kecamatan"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                  </div>
                </div>
                <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSchoolModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingSchool}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    {savingSchool ? 'Menyimpan...' : 'Simpan Sekolah'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {section === 'teachers' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {isSuperAdmin ? (
                <>
                  <strong>Admin Pusat</strong>: kelola seluruh akun lintas sekolah, pindahkan sekolah pengguna, serta tunjuk atau cabut <strong>Admin Sekolah</strong>.
                </>
              ) : (
                <>
                  <strong>Admin Sekolah ({currentUser.schoolName})</strong>: hanya menampilkan dan mengelola akun Guru Mapel &amp; Guru BK di sekolah Anda.
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isSuperAdmin && schoolsList.length > 0 && (
                <select
                  value={schoolFilter}
                  onChange={(e) => setSchoolFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                >
                  <option value="ALL">Semua Sekolah ({schoolsList.length})</option>
                  {schoolsList.map((sch) => (
                    <option key={sch.id} value={sch.id}>
                      {sch.name}
                    </option>
                  ))}
                </select>
              )}
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit">
                {(
                  [
                    { id: 'ALL', label: 'Semua' },
                    { id: 'guru', label: 'Guru' },
                    { id: 'bk', label: 'Guru BK' },
                    { id: 'admin', label: 'Admin' },
                  ] as const
                ).map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setRoleFilter(r.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                      roleFilter === r.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 font-semibold text-left">
                <tr>
                  <th className="py-3 px-5">Nama & Email</th>
                  <th className="py-3 px-4">Sekolah & Bidang</th>
                  <th className="py-3 px-4">Aktivitas / Kelengkapan</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Kontrol Login</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredUsers.map((u) => {
                  const ownCls = snapshot.classes.filter((c) => c.ownerId === u.uid).length;
                  const ownStu = snapshot.students.filter((s) => s.ownerId === u.uid).length;
                  const ownJrn = snapshot.journals.filter((j) => j.ownerId === u.uid).length;
                  const ownBkCases = (snapshot.bkCases || []).filter(
                    (c) => c.counselorUid === u.uid,
                  ).length;
                  const completeness = Math.min(
                    100,
                    (ownCls > 0 ? 35 : 0) + (ownStu > 0 ? 35 : 0) + (ownJrn > 0 ? 30 : 0),
                  );
                  return (
                    <tr key={u.uid}>
                      <td className="py-3.5 px-5">
                        <div className="font-bold text-slate-900 dark:text-white">{u.fullName}</div>
                        <div className="text-xs text-slate-500">{u.email}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        {isSuperAdmin && onMoveUserSchool && schoolsList.length > 0 && u.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase() ? (
                          <select
                            value={resolveSchoolId(u)}
                            onChange={(e) => {
                              const next = schoolsList.find((s) => s.id === e.target.value);
                              if (next) {
                                void onMoveUserSchool(u, next.id, next.name, next.educationLevel);
                              }
                            }}
                            className="mb-1 max-w-[200px] px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                          >
                            {schoolsList.map((sch) => (
                              <option key={sch.id} value={sch.id}>
                                {sch.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {u.schoolName}
                          </div>
                        )}
                        <div className="text-slate-500">
                          {u.educationLevel} · {u.role === 'bk' ? 'Bimbingan & Konseling' : u.subject || '-'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs tabular-nums">
                        {u.role === 'bk' ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                              <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span>{ownBkCases} catatan konseling</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] text-slate-500">
                                Binaan:{' '}
                                <strong className="text-slate-700 dark:text-slate-300">
                                  {(u.assignedClassNames || []).length > 0
                                    ? u.assignedClassNames!.join(', ')
                                    : 'Semua kelas'}
                                </strong>
                              </span>
                              {onUpdateBkAssignedClasses && (
                                <button
                                  type="button"
                                  onClick={() => openAssignBkModal(u)}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                >
                                  <SlidersHorizontal className="w-3 h-3" />
                                  Atur
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="w-28 bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden mb-1">
                              <div
                                className="bg-emerald-600 h-full rounded-full"
                                style={{ width: `${completeness}%` }}
                              />
                            </div>
                            <span className="text-slate-500">
                              {ownCls} kelas · {ownStu} siswa · {ownJrn} jurnal
                            </span>
                          </>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          value={u.role}
                          disabled={
                            u.uid === currentUser.uid ||
                            u.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() ||
                            (!isSuperAdmin && u.role === 'admin')
                          }
                          onChange={(e) => {
                            const nextRole = e.target.value as UserRole;
                            if (nextRole === 'admin' && isSuperAdmin && onToggleSchoolAdmin) {
                              void onToggleSchoolAdmin(u, true);
                            } else if (u.role === 'admin' && isSuperAdmin && onToggleSchoolAdmin) {
                              void onToggleSchoolAdmin(u, false);
                            } else {
                              void onUpdateTeacherRole(u.uid, nextRole);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold disabled:opacity-60"
                        >
                          <option value="guru">Guru Mapel</option>
                          <option value="bk">Guru BK</option>
                          {isSuperAdmin && <option value="admin">Admin Sekolah</option>}
                        </select>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-bold capitalize">
                        <span
                          className={
                            u.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : u.status === 'pending'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-rose-600 dark:text-rose-400'
                          }
                        >
                          {u.status === 'active'
                            ? 'Aktif'
                            : u.status === 'pending'
                              ? 'Pending'
                              : 'Suspended'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {isSuperAdmin &&
                            onToggleSchoolAdmin &&
                            u.uid !== currentUser.uid &&
                            u.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase() && (
                              <button
                                type="button"
                                onClick={() => onToggleSchoolAdmin(u, u.role !== 'admin')}
                                title={
                                  u.role === 'admin'
                                    ? 'Cabut hak Admin Sekolah'
                                    : 'Jadikan Admin Sekolah untuk sekolahnya'
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                                  u.role === 'admin'
                                    ? 'border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                    : 'border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300'
                                }`}
                              >
                                {u.role === 'admin' ? (
                                  <>
                                    <ShieldAlert className="w-3.5 h-3.5" /> Cabut Admin
                                  </>
                                ) : (
                                  <>
                                    <ShieldCheck className="w-3.5 h-3.5" /> Jadikan Admin
                                  </>
                                )}
                              </button>
                            )}
                          {u.status !== 'active' && (
                            <button
                              onClick={() => onUpdateTeacherStatus(u.uid, 'active')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" /> Setujui
                            </button>
                          )}
                          {u.status === 'active' && u.uid !== currentUser.uid && (isSuperAdmin || u.role !== 'admin') && (
                            <button
                              onClick={() => onUpdateTeacherStatus(u.uid, 'suspended')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" /> Suspend
                            </button>
                          )}
                          {onDeleteTeacher &&
                            u.uid !== currentUser.uid &&
                            u.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase() &&
                            (isSuperAdmin || u.role !== 'admin') && (
                              <button
                                onClick={() => onDeleteTeacher(u)}
                                title={`Hapus akun ${u.fullName}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Hapus
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                      Tidak ada akun pada filter role ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'master' && (
        <div className="space-y-5">
          {/* Master Classes Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Master Data Kelas & Siswa Sekolah
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Data siswa yang dikelola Admin di sini otomatis tersedia saat guru memilih kelas di halaman <strong>Kelas & Siswa</strong>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {mode === 'cloud' && masterClasses.length === 0 && onSeedMasterData && (
                <button
                  onClick={handleSeedMaster}
                  disabled={seedingMaster}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Database className="w-3.5 h-3.5" />
                  {seedingMaster ? 'Memuat...' : 'Muat Data Master Contoh'}
                </button>
              )}
              <button
                onClick={openAddMc}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Kelas Master
              </button>
            </div>
          </div>

          {/* Master Classes Grid */}
          {masterClasses.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center">
              <Database className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
                Belum ada kelas master. Tambahkan kelas master agar guru dapat langsung memilih kelas beserta daftar siswanya.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {masterClasses.map((mc) => {
                const isSelected = mc.id === resolvedMasterClassId;
                const stuCount = masterStudents.filter((s) => s.masterClassId === mc.id).length;
                return (
                  <div
                    key={mc.id}
                    onClick={() => setSelectedMasterClassId(mc.id)}
                    className={`rounded-2xl p-4 border transition-all cursor-pointer bg-white dark:bg-slate-900 ${
                      isSelected
                        ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                        : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                          {mc.educationLevel} · {mc.semester} {mc.academicYear}
                        </div>
                        <h4 className="font-display text-lg font-bold text-slate-900 dark:text-white truncate mt-0.5">
                          Kelas {mc.name}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          Wali: {mc.homeroomTeacher || '-'}
                        </p>
                      </div>
                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          onClick={() => openEditMc(mc)}
                          title="Edit kelas master"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => onDeleteMasterClass(mc.id)}
                          title="Hapus kelas master"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {stuCount} siswa terdaftar
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Master Students Table for selected class */}
          {activeMasterClass && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Daftar Siswa Master — Kelas {activeMasterClass.name}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Urut otomatis sesuai alfabet (A–Z) · Format CSV impor:{' '}
                    <span className="font-mono">NIS,Nama Lengkap,L/P</span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.txt"
                    className="hidden"
                    onChange={handleImportMasterCsv}
                  />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Impor CSV
                  </button>
                  <button
                    onClick={handleExportMasterCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Ekspor CSV
                  </button>
                  <button
                    onClick={openAddMs}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Siswa Master
                  </button>
                </div>
              </div>

              <div className="px-4 sm:px-5 py-3 bg-slate-50/70 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
                <div className="relative max-w-sm w-full">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={masterSearch}
                    onChange={(e) => setMasterSearch(e.target.value)}
                    placeholder="Cari nama atau NIS siswa master..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl w-fit">
                  {(['ALL', 'L', 'P'] as const).map((g) => (
                    <button
                      key={g}
                      onClick={() => setMasterGender(g)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        masterGender === g
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {g === 'ALL' ? 'Semua' : g === 'L' ? 'Laki-laki' : 'Perempuan'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 font-semibold text-left">
                    <tr>
                      <th className="py-3 px-5 w-12">No</th>
                      <th className="py-3 px-4">NIS / NISN</th>
                      <th className="py-3 px-4">Nama Lengkap</th>
                      <th className="py-3 px-4 text-center">L/P</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredMasterStudents.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                          Belum ada siswa master di kelas ini.
                        </td>
                      </tr>
                    ) : (
                      filteredMasterStudents.map((s, idx) => (
                        <tr key={s.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-5 font-mono text-xs text-slate-500 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                            {s.nis}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                            {s.name}
                          </td>
                          <td className="py-3 px-4 text-center text-xs font-semibold">
                            {s.gender}
                          </td>
                          <td className="py-3 px-4 text-xs font-semibold">
                            <span className={s.active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}>
                              {s.active ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </td>
                          <td className="py-3 px-5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                onClick={() => openEditMs(s)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                                aria-label="Edit siswa master"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => onDeleteMasterStudent(s.id)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                aria-label="Hapus siswa master"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {filteredMasterStudents.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500">
                    Belum ada siswa master di kelas ini.
                  </p>
                ) : (
                  filteredMasterStudents.map((s, idx) => (
                    <div key={s.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {idx + 1}. {s.name}
                        </div>
                        <div className="text-xs text-slate-500 font-mono mt-0.5 tabular-nums">
                          {s.nis} · {s.gender === 'L' ? 'Laki-laki' : 'Perempuan'} ·{' '}
                          <span className={s.active ? 'text-emerald-600' : 'text-slate-400'}>
                            {s.active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => openEditMs(s)}
                          className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => onDeleteMasterStudent(s.id)}
                          className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {section === 'settings' && (
        <div className="space-y-6 max-w-3xl">
          <form
            onSubmit={submitSettings}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-6"
          >
            <div className="space-y-5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Pengaturan Global Sistem
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1.5">Mode Registrasi Guru Baru</label>
                  <select
                    value={regMode}
                    onChange={(e) => setRegMode(e.target.value as RegistrationMode)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    <option value="approval">Perlu Persetujuan Admin (status pending)</option>
                    <option value="auto">Otomatis Aktif setelah mendaftar</option>
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Catatan: Pendaftaran akun <strong>Guru BK</strong> tetap selalu berstatus <em>pending</em> hingga disetujui Admin.
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Bobot Formatif Default (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={defF}
                    onChange={(e) => setDefF(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Bobot Sumatif Default (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={defS}
                    onChange={(e) => setDefS(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">KKTP Default</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={defKktp}
                    onChange={(e) => setDefKktp(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Pengumuman Internal</label>
                  <textarea
                    rows={3}
                    value={announcement}
                    onChange={(e) => setAnnouncement(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Kop Surat Default — Dinas/Yayasan</label>
                  <input
                    value={defAgency}
                    onChange={(e) => setDefAgency(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Nama Sekolah Default</label>
                  <input
                    value={defSchool}
                    onChange={(e) => setDefSchool(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Alamat Default</label>
                  <input
                    value={defAddr}
                    onChange={(e) => setDefAddr(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 dark:border-slate-800 pt-6 space-y-5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-sky-600 text-white flex items-center justify-center">
                  <Code2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Profil Pengembang Aplikasi
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ditampilkan di halaman utama (beranda & dashboard) dan dapat diperbarui kapan saja oleh Admin.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Nama Pengembang</label>
                  <input
                    value={devName}
                    maxLength={120}
                    onChange={(e) => setDevName(e.target.value)}
                    placeholder="Contoh: Indra Kusuma, M.Pd."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Peran / Jabatan</label>
                  <input
                    value={devRole}
                    maxLength={120}
                    onChange={(e) => setDevRole(e.target.value)}
                    placeholder="Guru & Pengembang Aplikasi"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Sekolah / Instansi</label>
                  <input
                    value={devSchool}
                    maxLength={160}
                    onChange={(e) => setDevSchool(e.target.value)}
                    placeholder="SMP Negeri 1 Nusantara"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Nomor HP / WhatsApp</label>
                  <input
                    value={devPhone}
                    maxLength={40}
                    onChange={(e) => setDevPhone(e.target.value)}
                    placeholder="0812-3456-7890"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Email Kontak</label>
                  <input
                    type="email"
                    value={devEmail}
                    maxLength={254}
                    onChange={(e) => setDevEmail(e.target.value)}
                    placeholder="email@sekolah.sch.id"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Tautan Website / Portofolio</label>
                  <input
                    type="url"
                    value={devWebsite}
                    maxLength={300}
                    onChange={(e) => setDevWebsite(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div className="sm:col-span-2 space-y-3">
                  <label className="block text-xs font-semibold">
                    Foto Profil Pengembang (Opsional)
                  </label>
                  <div className="flex flex-wrap items-center gap-4 p-4 rounded-xl bg-gradient-to-br from-indigo-50/70 via-white to-sky-50/70 dark:from-indigo-950/30 dark:via-slate-800/60 dark:to-sky-950/20 border border-indigo-200/70 dark:border-slate-700/80">
                    {devPhotoUrl.trim() &&
                    isSafeImageSrc(devPhotoUrl.trim()) &&
                    devPhotoFailedUrl !== devPhotoUrl.trim() ? (
                      <img
                        src={devPhotoUrl.trim()}
                        alt="Pratinjau foto pengembang"
                        referrerPolicy="no-referrer"
                        onError={() => setDevPhotoFailedUrl(devPhotoUrl.trim())}
                        className="w-16 h-16 rounded-2xl object-cover shrink-0 ring-2 ring-white dark:ring-slate-800 shadow-sm bg-indigo-100 dark:bg-indigo-900/40"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-sky-500 text-white font-display font-extrabold text-lg flex items-center justify-center shrink-0 shadow-sm">
                        {devInitials || <Code2 className="w-6 h-6" />}
                      </div>
                    )}
                    <div className="flex-1 min-w-[200px] space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-xs font-semibold cursor-pointer hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors">
                          <Upload className="w-3.5 h-3.5" />
                          {uploadingDevPhoto ? 'Memproses...' : 'Unggah Foto'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            disabled={uploadingDevPhoto}
                            className="hidden"
                            onChange={handleDevPhotoUpload}
                          />
                        </label>
                        {devPhotoUrl.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              setDevPhotoUrl('');
                              setDevPhotoFailedUrl(null);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Hapus Foto
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isImageDataUrl(devPhotoUrl)
                          ? `Foto lokal terunggah (~${Math.max(1, Math.round((devPhotoUrl.length * 0.75) / 1024))} KB). Klik Simpan untuk menerapkan ke halaman utama.`
                          : 'Format JPG, PNG, atau WebP (maks. 5 MB), otomatis dikompres agar ringan.'}
                      </p>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Atau gunakan URL foto eksternal (opsional)
                    </label>
                    <input
                      type="url"
                      value={isImageDataUrl(devPhotoUrl) ? '' : devPhotoUrl}
                      maxLength={500}
                      onChange={(e) => {
                        setDevPhotoUrl(e.target.value);
                        setDevPhotoFailedUrl(null);
                      }}
                      placeholder={
                        isImageDataUrl(devPhotoUrl)
                          ? 'Foto unggahan aktif — tempel URL baru untuk mengganti'
                          : 'https://... (kosongkan untuk menggunakan inisial nama)'
                      }
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Deskripsi / Pesan Singkat</label>
                  <textarea
                    rows={3}
                    value={devBio}
                    maxLength={600}
                    onChange={(e) => setDevBio(e.target.value)}
                    placeholder="Tuliskan deskripsi singkat mengenai pengembang atau tujuan aplikasi..."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-700 hover:to-sky-700 text-white text-sm font-semibold shadow-sm cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Simpan Pengaturan & Profil Pengembang
            </button>
          </form>

          {/* Live Preview */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              Pratinjau Tampilan Pengembang di Halaman Utama
            </div>
            <DeveloperCard
              settings={{
                ...snapshot.settings,
                developerName: devName,
                developerRole: devRole,
                developerSchool: devSchool,
                developerEmail: devEmail,
                developerPhone: devPhone,
                developerWebsite: devWebsite,
                developerBio: devBio,
                developerPhotoUrl: devPhotoUrl,
              }}
              compact
            />
          </div>

          {/* School Hero Slideshow Manager */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 text-white flex items-center justify-center shrink-0">
                  <ImageIcon className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Galeri Foto Halaman Utama (Slide 5 Detik)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Unggah hingga {MAX_HERO_SLIDES} foto kegiatan sekolah (JPG/PNG/WebP). Foto dikompresi otomatis agar aplikasi tetap ringan dan tampil bergantian setiap 5 detik.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                    draftSlides.length >= MAX_HERO_SLIDES || uploadingSlides
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed'
                      : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 cursor-pointer'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingSlides ? 'Mengompresi...' : 'Unggah Foto'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    disabled={draftSlides.length >= MAX_HERO_SLIDES || uploadingSlides}
                    onChange={handleHeroSlidesUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {draftSlides.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2 bg-slate-50/60 dark:bg-slate-800/30">
                <ImageIcon className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Belum ada foto sekolah yang diunggah
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Halaman utama akan menampilkan foto ilustrasi bawaan sampai Anda mengunggah foto kegiatan atau gedung sekolah.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {draftSlides.map((slide, idx) => {
                  const approxKb = Math.max(1, Math.round((slide.imageDataUrl.length * 0.75) / 1024));
                  return (
                    <div
                      key={slide.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50/50 dark:bg-slate-800/40 flex flex-col"
                    >
                      <div className="relative aspect-[16/10] bg-slate-200 dark:bg-slate-800">
                        <img
                          src={slide.imageDataUrl}
                          alt={slide.caption || `Slide sekolah ${idx + 1}`}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-slate-950/65 text-white text-[10px] font-bold">
                          Slide #{idx + 1}
                        </span>
                        <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-slate-950/65 text-emerald-300 text-[10px] font-semibold">
                          ~{approxKb} KB
                        </span>
                      </div>
                      <div className="p-3 space-y-2.5 flex-1 flex flex-col">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Keterangan Singkat (Opsional)
                          </label>
                          <input
                            type="text"
                            maxLength={120}
                            value={slide.caption ?? ''}
                            onChange={(e) => {
                              const value = e.target.value;
                              setDraftSlides((prev) =>
                                prev.map((item) =>
                                  item.id === slide.id ? { ...item, caption: value } : item,
                                ),
                              );
                              setSlidesDirty(true);
                            }}
                            placeholder="Misal: Upacara Bendera Senin Pagi"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-1.5 mt-auto pt-1">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="Geser ke kiri"
                              disabled={idx === 0}
                              onClick={() => handleMoveSlide(idx, -1)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Geser ke kanan"
                              disabled={idx === draftSlides.length - 1}
                              onClick={() => handleMoveSlide(idx, 1)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setDraftSlides((prev) => prev.filter((item) => item.id !== slide.id));
                              setSlidesDirty(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Hapus
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                <span>
                  <strong className="text-slate-700 dark:text-slate-200">
                    {draftSlides.length}/{MAX_HERO_SLIDES}
                  </strong>{' '}
                  foto • total{' '}
                  <strong className="text-slate-700 dark:text-slate-200">~{totalSlidesKb} KB</strong>
                </span>
                {slidesDirty && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-semibold text-[11px]">
                    Perubahan belum disimpan
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={savingSlides || uploadingSlides}
                onClick={handleSaveSlidesClick}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 hover:from-rose-700 hover:to-amber-600 disabled:opacity-60 text-white text-xs font-semibold shadow-sm cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {savingSlides ? 'Menyimpan...' : 'Simpan Foto Slide'}
              </button>
            </div>
          </div>
        </div>
      )}

      {section === 'logs' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {snapshot.auditLogs.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">Belum ada aktivitas tercatat.</p>
            ) : (
              snapshot.auditLogs.map((log) => (
                <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {log.actorName}{' '}
                      <span className="font-mono font-medium text-indigo-600 dark:text-indigo-400">
                        [{log.action}]
                      </span>{' '}
                      {log.target && <span className="text-slate-500">→ {log.target}</span>}
                    </div>
                    {log.details && <p className="text-slate-600 dark:text-slate-400">{log.details}</p>}
                  </div>
                  <span className="font-mono text-slate-400 shrink-0 tabular-nums">
                    {formatDateIndo(log.createdAt)} · {log.createdAt.slice(11, 16)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {section === 'storage' && currentUser.role === 'admin' && (
        <DataSaveView
          user={currentUser}
          mode={mode}
          online={online}
          snapshot={snapshot}
          onExecuteRestore={
            onExecuteRestore ||
            (async () => ({
              ok: false,
              restoredCount: 0,
              message: 'Fitur pemulihan belum tersedia pada sesi ini.',
            }))
          }
          onBackupConfigChanged={onBackupConfigChanged}
          onSyncRppMetadata={onSyncRppMetadata}
          notify={notify}
        />
      )}

      {/* Master Class Modal */}
      {mcModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={submitMc}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {editingMc ? 'Edit Kelas Master' : 'Tambah Kelas Master'}
              </h3>
              <button
                type="button"
                onClick={() => setMcModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-semibold mb-1">Nama Kelas</label>
                <input
                  value={mcName}
                  onChange={(e) => setMcName(e.target.value)}
                  placeholder="Contoh: VII-A atau VIII-B"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tahun Ajaran</label>
                <input
                  value={mcYear}
                  onChange={(e) => setMcYear(e.target.value)}
                  placeholder="2026/2027"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Semester</label>
                <select
                  value={mcSemester}
                  onChange={(e) => setMcSemester(e.target.value as Semester)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Jenjang</label>
                <select
                  value={mcLevel}
                  onChange={(e) => setMcLevel(e.target.value as EducationLevel)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="SD">SD</option>
                  <option value="SMP">SMP</option>
                  <option value="SMA">SMA</option>
                  <option value="SMK">SMK</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Wali Kelas (Opsional)</label>
                <input
                  value={mcHomeroom}
                  onChange={(e) => setMcHomeroom(e.target.value)}
                  placeholder="Nama wali kelas"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMcModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
              >
                Simpan Kelas Master
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Master Student Modal */}
      {msModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={submitMs}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {editingMs ? 'Edit Siswa Master' : 'Tambah Siswa Master'}
              </h3>
              <button
                type="button"
                onClick={() => setMsModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">NIS / NISN</label>
                <input
                  value={msNis}
                  onChange={(e) => setMsNis(e.target.value)}
                  placeholder="262708011"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Nama Lengkap</label>
                <input
                  value={msName}
                  onChange={(e) => setMsName(e.target.value)}
                  placeholder="Nama lengkap siswa"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Jenis Kelamin</label>
                  <select
                    value={msGender}
                    onChange={(e) => setMsGender(e.target.value as Gender)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={msActive}
                      onChange={(e) => setMsActive(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Siswa Aktif
                  </label>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMsModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
              >
                Simpan Siswa Master
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Admin BK Assigned Classes Modal */}
      {assignTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={submitAdminBkAssign}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Atur Kelas Binaan BK
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {assignTargetUser.fullName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignTargetUser(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                Terpilih: {assignDraft.length} / {allSchoolClassNames.length} kelas
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setAssignDraft([...allSchoolClassNames])}
                  className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Pilih Semua
                </button>
                <button
                  type="button"
                  onClick={() => setAssignDraft([])}
                  className="font-semibold text-slate-500 hover:text-rose-600 hover:underline cursor-pointer"
                >
                  Kosongkan
                </button>
              </div>
            </div>
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
              {allSchoolClassNames.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">
                  Belum ada data kelas di sekolah.
                </p>
              ) : (
                allSchoolClassNames.map((clsName) => {
                  const norm = clsName.toLowerCase();
                  const checked = assignDraft.some((d) => d.trim().toLowerCase() === norm);
                  return (
                    <button
                      key={clsName}
                      type="button"
                      onClick={() => toggleAdminBkClass(clsName)}
                      className={`w-full px-4 py-2.5 flex items-center justify-between text-left cursor-pointer ${
                        checked
                          ? 'bg-indigo-50/80 dark:bg-indigo-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        Kelas {clsName}
                      </span>
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAssignTargetUser(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingAssign}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingAssign ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
