import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { PWAInstallButton } from './PWAInstallButton';
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  Printer,
  ShieldCheck,
  Sun,
  Moon,
  UserPlus,
  LogIn,
} from 'lucide-react';
import {
  AVATAR_ADMIN_IMG,
  AVATAR_BUDI_IMG,
  AVATAR_SITI_IMG,
  HERO_CLASSROOM_IMG,
  SEED_ADMIN_UID,
  SEED_BK_1_UID,
  SEED_GURU_1_UID,
  SEED_GURU_2_UID,
} from '../data/seedData';
import { DeveloperCard } from './DeveloperCard';
import {
  DEFAULT_SCHOOL_ID,
  HERO_SLIDE_INTERVAL_MS,
  isSafeImageSrc,
  type EducationLevel,
  type GlobalSettings,
  type HeroSlide,
  type RegistrationMode,
  type School,
  type UserProfile,
} from '../types/edulog';

interface LandingAuthProps {
  darkMode: boolean;
  onToggleDark: () => void;
  registrationMode: RegistrationMode;
  settings: GlobalSettings;
  schools?: School[];
  heroSlides?: HeroSlide[];
  authLoading: boolean;
  needsOnboardingEmail?: string | null;
  needsOnboardingName?: string | null;
  onGoogleLogin: () => void;
  onCompleteGoogleOnboarding: (payload: {
    fullName: string;
    nip: string;
    schoolId: string;
    schoolName: string;
    educationLevel: EducationLevel;
    subject: string;
    role: 'guru' | 'bk';
  }) => Promise<void>;
  onCancelOnboarding: () => void;
  onEnterDemo: (uid: string) => void;
  onDemoRegister: (payload: {
    fullName: string;
    nip: string;
    email: string;
    schoolId: string;
    schoolName: string;
    educationLevel: EducationLevel;
    subject: string;
    role: 'guru' | 'bk';
  }) => void;
  pendingUser?: UserProfile | null;
  onSignOut: () => void;
  demoUsers: UserProfile[];
}

export function LandingAuth({
  darkMode,
  onToggleDark,
  registrationMode,
  settings,
  schools = [],
  heroSlides = [],
  authLoading,
  needsOnboardingEmail,
  needsOnboardingName,
  onGoogleLogin,
  onCompleteGoogleOnboarding,
  onCancelOnboarding,
  onEnterDemo,
  onDemoRegister,
  pendingUser,
  onSignOut,
  demoUsers,
}: LandingAuthProps) {
  const activeSchools = useMemo(() => {
    const list = schools.filter((s) => s.status === 'active');
    if (list.length > 0) return list;
    return [
      {
        id: DEFAULT_SCHOOL_ID,
        name: settings.defaultSchoolName || 'SMP Negeri 3 Gangga',
        educationLevel: 'SMP' as EducationLevel,
        status: 'active' as const,
        createdAt: '',
        updatedAt: '',
      },
    ];
  }, [schools, settings.defaultSchoolName]);

  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState(needsOnboardingName || '');
  const [nip, setNip] = useState('');
  const [email, setEmail] = useState('');
  const [selectedSchoolId, setSelectedSchoolId] = useState(activeSchools[0]?.id || DEFAULT_SCHOOL_ID);
  const [educationLevel, setEducationLevel] = useState<EducationLevel>(
    activeSchools[0]?.educationLevel || 'SMP',
  );
  const [subject, setSubject] = useState('Matematika');
  const [selectedRole, setSelectedRole] = useState<'guru' | 'bk'>('guru');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!activeSchools.some((s) => s.id === selectedSchoolId) && activeSchools.length > 0) {
      setSelectedSchoolId(activeSchools[0].id);
      setEducationLevel(activeSchools[0].educationLevel);
    }
  }, [activeSchools, selectedSchoolId]);

  const selectedSchoolObj =
    activeSchools.find((s) => s.id === selectedSchoolId) || activeSchools[0];

  // Lightweight 5-second school photo slideshow
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [slidePaused, setSlidePaused] = useState(false);
  const [failedSlideIds, setFailedSlideIds] = useState<Record<string, boolean>>({});

  const effectiveSlides = useMemo<HeroSlide[]>(() => {
    const valid = heroSlides.filter(
      (s) => s && s.id && isSafeImageSrc(s.imageDataUrl) && !failedSlideIds[s.id],
    );
    if (valid.length > 0) return valid;
    return [
      {
        id: 'default-hero',
        imageDataUrl: HERO_CLASSROOM_IMG,
        caption: 'Dari absensi pagi sampai cetak laporan F4 siap tanda tangan kepala sekolah.',
      },
    ];
  }, [heroSlides, failedSlideIds]);

  const safeSlideIndex = effectiveSlides.length > 0 ? activeSlideIndex % effectiveSlides.length : 0;
  const activeSlide = effectiveSlides[safeSlideIndex];

  useEffect(() => {
    if (effectiveSlides.length <= 1 || slidePaused) return;
    const timer = window.setInterval(() => {
      setActiveSlideIndex((prev) => (prev + 1) % effectiveSlides.length);
    }, HERO_SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [effectiveSlides.length, slidePaused, activeSlideIndex]);

  const handleOnboardingSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !selectedSchoolObj?.name) {
      setFormError('Nama lengkap dan sekolah wajib dipilih.');
      return;
    }
    setFormError('');
    await onCompleteGoogleOnboarding({
      fullName: fullName.trim(),
      nip: nip.trim(),
      schoolId: selectedSchoolObj.id,
      schoolName: selectedSchoolObj.name.trim(),
      educationLevel: selectedSchoolObj.educationLevel || educationLevel,
      subject:
        selectedRole === 'bk' ? 'Bimbingan & Konseling' : subject.trim() || 'Umum',
      role: selectedRole,
    });
  };

  const handleDemoRegisterSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || !selectedSchoolObj?.name) {
      setFormError('Nama lengkap, email, dan sekolah wajib dipilih.');
      return;
    }
    if (!email.includes('@')) {
      setFormError('Format email tidak valid.');
      return;
    }
    setFormError('');
    onDemoRegister({
      fullName: fullName.trim(),
      nip: nip.trim(),
      email: email.trim().toLowerCase(),
      schoolId: selectedSchoolObj.id,
      schoolName: selectedSchoolObj.name.trim(),
      educationLevel: selectedSchoolObj.educationLevel || educationLevel,
      subject:
        selectedRole === 'bk' ? 'Bimbingan & Konseling' : subject.trim() || 'Umum',
      role: selectedRole,
    });
  };

  const demoCards = [
    {
      uid: SEED_ADMIN_UID,
      label: 'Admin Sekolah',
      name: 'Indra Kusuma, M.Pd.',
      meta: 'Admin · Kelola Guru, BK & Master',
      avatar: AVATAR_ADMIN_IMG,
      labelColor: 'text-indigo-700 dark:text-indigo-300',
      accent:
        'bg-gradient-to-br from-indigo-50/90 to-violet-50/70 dark:from-indigo-950/40 dark:to-violet-950/20 border-indigo-200 dark:border-indigo-800/80 hover:border-indigo-500',
    },
    {
      uid: SEED_GURU_1_UID,
      label: 'Guru Aktif',
      name: 'Siti Rahma, S.Pd.',
      meta: 'Matematika · Kelas VIII-A',
      avatar: AVATAR_SITI_IMG,
      labelColor: 'text-emerald-700 dark:text-emerald-300',
      accent:
        'bg-gradient-to-br from-emerald-50/90 to-teal-50/70 dark:from-emerald-950/40 dark:to-teal-950/20 border-emerald-200 dark:border-emerald-800/80 hover:border-emerald-500',
    },
    {
      uid: SEED_BK_1_UID,
      label: 'Guru BK Aktif',
      name: 'Dewi Anggraini, S.Pd.',
      meta: 'BK · Rekap Absensi Sekolah',
      avatar: AVATAR_SITI_IMG,
      labelColor: 'text-sky-700 dark:text-sky-300',
      accent:
        'bg-gradient-to-br from-sky-50/90 to-cyan-50/70 dark:from-sky-950/40 dark:to-cyan-950/20 border-sky-200 dark:border-sky-800/80 hover:border-sky-500',
    },
    {
      uid: SEED_GURU_2_UID,
      label: 'Guru Pending',
      name: 'Budi Santoso, S.Pd.',
      meta: 'IPA · Menunggu Persetujuan',
      avatar: AVATAR_BUDI_IMG,
      labelColor: 'text-amber-700 dark:text-amber-300',
      accent:
        'bg-gradient-to-br from-amber-50/90 to-orange-50/70 dark:from-amber-950/40 dark:to-orange-950/20 border-amber-200 dark:border-amber-800/80 hover:border-amber-500',
    },
  ];

  // If user is signed in but account is pending/suspended
  if (pendingUser) {
    const isSuspended = pendingUser.status === 'suspended';
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
        <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur">
          <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
            <span className="font-display text-lg font-extrabold tracking-tight text-indigo-600 dark:text-indigo-400 whitespace-nowrap shrink-0">
              EduLog Pro
            </span>
            <button
              onClick={onSignOut}
              className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              Keluar
            </button>
          </div>
        </header>
        <div className="flex-1 flex items-center justify-center p-6">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-5"
          >
            <div
              className={`mx-auto w-14 h-14 rounded-2xl flex items-center justify-center ${
                isSuspended
                  ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400'
                  : 'bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400'
              }`}
            >
              <Clock3 className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                {isSuspended ? 'Akun Ditangguhkan' : 'Menunggu Persetujuan Admin'}
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {isSuspended
                  ? `Akun ${pendingUser.fullName} (${pendingUser.email}) saat ini ditangguhkan sementara oleh administrator sekolah.`
                  : `Terima kasih telah mendaftar, ${pendingUser.fullName}. Akun Anda (${pendingUser.schoolName} · ${pendingUser.subject}) sedang menunggu aktivasi oleh administrator.`}
              </p>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <span>{pendingUser.educationLevel}</span>
              <span aria-hidden="true">·</span>
              <span>{pendingUser.email}</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold capitalize">{pendingUser.status}</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <button
                onClick={() => onEnterDemo(SEED_ADMIN_UID)}
                className="px-4 py-2.5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white transition-colors cursor-pointer"
              >
                Coba Setujui via Demo Admin
              </button>
              <button
                onClick={onSignOut}
                className="px-4 py-2.5 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Kembali ke Halaman Masuk
              </button>
            </div>
          </motion.div>
        </div>
      </div>
    );
  }

  // Google first-time profile onboarding
  if (needsOnboardingEmail) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
        <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
            <span className="font-display text-lg font-extrabold tracking-tight text-indigo-600 dark:text-indigo-400 whitespace-nowrap shrink-0">
              EduLog Pro
            </span>
            <button
              onClick={onCancelOnboarding}
              className="text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Batal
            </button>
          </div>
        </header>
        <div className="flex-1 flex items-center justify-center p-6">
          <motion.form
            onSubmit={handleOnboardingSubmit}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5"
          >
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                Lengkapi Profil Guru
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Terhubung sebagai <span className="font-semibold text-slate-900 dark:text-slate-200">{needsOnboardingEmail}</span>.
                Status awal:{' '}
                <span className="font-semibold">
                  {registrationMode === 'auto' ? 'Langsung Aktif' : 'Menunggu Persetujuan Admin'}
                </span>
                .
              </p>
            </div>
            {formError && (
              <p className="text-sm text-rose-600 dark:text-rose-400 font-medium">{formError}</p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Nama Lengkap & Gelar
                </label>
                <input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Contoh: Rina Kartika, S.Pd."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  NIP / NUPTK (Opsional)
                </label>
                <input
                  value={nip}
                  onChange={(e) => setNip(e.target.value)}
                  placeholder="1990..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Jenjang
                </label>
                <select
                  value={educationLevel}
                  onChange={(e) => setEducationLevel(e.target.value as EducationLevel)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="SD">SD</option>
                  <option value="SMP">SMP</option>
                  <option value="SMA">SMA</option>
                  <option value="SMK">SMK</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Pilih Sekolah
                </label>
                <select
                  value={selectedSchoolId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedSchoolId(nextId);
                    const match = activeSchools.find((s) => s.id === nextId);
                    if (match) setEducationLevel(match.educationLevel);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                >
                  {activeSchools.map((sch) => (
                    <option key={sch.id} value={sch.id}>
                      {sch.name} ({sch.educationLevel}{sch.city ? ` · ${sch.city}` : ''})
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Data sekolah, kalender, dan jadwal Anda akan terisolasi hanya untuk sekolah yang dipilih.
                </p>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Peran Akun
                </label>
                <select
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value as 'guru' | 'bk')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="guru">Guru Mata Pelajaran</option>
                  <option value="bk">Guru Bimbingan & Konseling (BK) — Wajib Approval Admin</option>
                </select>
              </div>
              {selectedRole !== 'bk' && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Mata Pelajaran Utama
                  </label>
                  <input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Contoh: Bahasa Indonesia"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>
              )}
            </div>
            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {authLoading ? 'Menyimpan Profil...' : 'Simpan & Masuk ke EduLog Pro'}
            </button>
          </motion.form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen edulog-canvas text-slate-900 dark:text-slate-100">
      {/* Clean 3-zone Top Bar Contract with vibrant gradient accent */}
      <header className="sticky top-0 z-30 border-b border-indigo-200/60 dark:border-slate-800/80 bg-white/85 dark:bg-slate-950/85 backdrop-blur-md">
        <div className="h-1 w-full bg-gradient-to-r from-indigo-500 via-sky-500 via-emerald-500 to-amber-400" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#beranda"
            className="font-display text-lg font-extrabold tracking-tight bg-gradient-to-r from-indigo-600 via-violet-600 to-emerald-600 dark:from-indigo-400 dark:via-sky-400 dark:to-emerald-400 bg-clip-text text-transparent whitespace-nowrap shrink-0"
          >
            EduLog Pro
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#fitur" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors whitespace-nowrap shrink-0">
              Fitur Utama
            </a>
            <a href="#demo-akses" className="hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors whitespace-nowrap shrink-0">
              Akses Demo
            </a>
            <a href="#pengembang" className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors whitespace-nowrap shrink-0">
              Pengembang
            </a>
            <a href="#cetak-f4" className="hover:text-amber-600 dark:hover:text-amber-400 transition-colors whitespace-nowrap shrink-0">
              Cetak F4
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              onClick={onToggleDark}
              className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Ganti tema terang atau gelap"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
            </button>
            <button
              onClick={onGoogleLogin}
              disabled={authLoading}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-700 hover:to-sky-700 rounded-xl shadow-sm transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              Masuk Google
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Hero */}
      <main id="beranda" className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-16 lg:pt-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Hero Copy + Auth Card */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28 }}
            className="lg:col-span-6 flex flex-col justify-between space-y-6"
          >
            <div className="space-y-4">
              <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                Administrasi Guru Terpadu · Kurikulum Merdeka · Format F4
              </p>
              <h1
                className="font-display font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.12]"
                style={{ fontSize: 'clamp(2rem, 3.6vw, 3.1rem)', textWrap: 'balance' }}
              >
                Kelola kelas, nilai per TP, dan jurnal mengajar dalam satu ruang kerja rapi.
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                Dirancang untuk guru SD, SMP, SMA, dan SMK. Catat kehadiran harian, olah nilai
                formatif dan sumatif otomatis, susun refleksi mengajar, lalu cetak rapi di kertas
                F4 (215mm × 330mm).
              </p>
            </div>

            {/* Auth Form Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                <button
                  onClick={() => {
                    setAuthTab('login');
                    setFormError('');
                  }}
                  className={`flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                    authTab === 'login'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <LogIn className="w-4 h-4" />
                  Masuk Akun
                </button>
                <button
                  onClick={() => {
                    setAuthTab('register');
                    setFormError('');
                  }}
                  className={`flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                    authTab === 'register'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <UserPlus className="w-4 h-4" />
                  Daftar Guru Baru
                </button>
              </div>

              {authTab === 'login' ? (
                <div className="space-y-4">
                  <button
                    onClick={onGoogleLogin}
                    disabled={authLoading}
                    className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-sky-600 hover:from-indigo-700 hover:via-violet-700 hover:to-sky-700 disabled:opacity-60 text-white text-sm font-semibold shadow-sm flex items-center justify-center gap-2.5 transition-all cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    {authLoading ? 'Menghubungkan Akun...' : 'Masuk dengan Google (Cloud Firestore)'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Data setiap guru tersimpan terpisah di cloud dan hanya dapat diakses oleh pemilik
                    akun. Gunakan panel akses cepat di bawah untuk langsung mencoba data contoh.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleDemoRegisterSubmit} className="space-y-3">
                  {formError && (
                    <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{formError}</p>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Nama Lengkap & Gelar"
                      className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      required
                    />
                    <input
                      value={nip}
                      onChange={(e) => setNip(e.target.value)}
                      placeholder="NIP / NUPTK (Opsional)"
                      className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email Guru"
                      className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      required
                    />
                    <select
                      value={educationLevel}
                      onChange={(e) => setEducationLevel(e.target.value as EducationLevel)}
                      className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="SD">SD</option>
                      <option value="SMP">SMP</option>
                      <option value="SMA">SMA</option>
                      <option value="SMK">SMK</option>
                    </select>
                    <select
                      value={selectedRole}
                      onChange={(e) => setSelectedRole(e.target.value as 'guru' | 'bk')}
                      className="sm:col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="guru">Daftar sebagai Guru Mata Pelajaran</option>
                      <option value="bk">Daftar sebagai Guru BK (Wajib Approval Admin)</option>
                    </select>
                    <select
                      value={selectedSchoolId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedSchoolId(nextId);
                        const match = activeSchools.find((s) => s.id === nextId);
                        if (match) setEducationLevel(match.educationLevel);
                      }}
                      className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      required
                    >
                      {activeSchools.map((sch) => (
                        <option key={sch.id} value={sch.id}>
                          {sch.name} ({sch.educationLevel})
                        </option>
                      ))}
                    </select>
                    {selectedRole === 'bk' ? (
                      <input
                        value="Bimbingan & Konseling"
                        readOnly
                        className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/60 text-sm text-slate-500"
                      />
                    ) : (
                      <input
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        placeholder="Mata Pelajaran"
                        className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        required
                      />
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                    <button
                      type="submit"
                      className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors cursor-pointer"
                    >
                      Daftarkan Akun Demo
                    </button>
                    <button
                      type="button"
                      onClick={onGoogleLogin}
                      className="py-2.5 px-4 rounded-xl border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Daftar via Google
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Mode registrasi saat ini:{' '}
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {registrationMode === 'auto'
                        ? 'Otomatis Aktif'
                        : 'Menunggu Persetujuan Admin (status pending)'}
                    </span>
                    .
                  </p>
                </form>
              )}
            </div>
          </motion.div>

          {/* Right Hero Visual: Lightweight 5-Second School Photo Slideshow */}
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.35 }}
            onMouseEnter={() => setSlidePaused(true)}
            onMouseLeave={() => setSlidePaused(false)}
            onFocus={() => setSlidePaused(true)}
            onBlur={() => setSlidePaused(false)}
            className="group lg:col-span-6 relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 min-h-[300px] sm:min-h-[340px] lg:min-h-full bg-gradient-to-br from-indigo-100 to-emerald-50 dark:from-slate-900 dark:to-indigo-950"
          >
            {effectiveSlides.map((slide, idx) => {
              const isActive = idx === safeSlideIndex;
              return (
                <img
                  key={slide.id}
                  src={slide.imageDataUrl}
                  alt={slide.caption || `Dokumentasi kegiatan sekolah ${idx + 1}`}
                  loading={idx === 0 || isActive ? 'eager' : 'lazy'}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => {
                    if (slide.id !== 'default-hero') {
                      setFailedSlideIds((prev) => ({ ...prev, [slide.id]: true }));
                    }
                  }}
                  className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-700 ease-in-out ${
                    isActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                />
              );
            })}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent pointer-events-none" />

            {effectiveSlides.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Foto sebelumnya"
                  onClick={() =>
                    setActiveSlideIndex(
                      (safeSlideIndex - 1 + effectiveSlides.length) % effectiveSlides.length,
                    )
                  }
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-950/45 hover:bg-slate-950/70 text-white backdrop-blur-sm flex items-center justify-center transition-opacity opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="Foto berikutnya"
                  onClick={() => setActiveSlideIndex((safeSlideIndex + 1) % effectiveSlides.length)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-950/45 hover:bg-slate-950/70 text-white backdrop-blur-sm flex items-center justify-center transition-opacity opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}

            <div className="absolute bottom-0 inset-x-0 p-6 text-white space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-emerald-300">
                  {settings.defaultSchoolName || 'Galeri Sekolah'}
                </p>
                {effectiveSlides.length > 1 && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-950/55 backdrop-blur-sm text-white/90 tabular-nums">
                    {safeSlideIndex + 1} / {effectiveSlides.length}
                  </span>
                )}
              </div>
              <p className="font-display text-lg sm:text-xl font-bold leading-snug max-w-md">
                {activeSlide?.caption ||
                  'Dari absensi pagi sampai cetak laporan F4 siap tanda tangan kepala sekolah.'}
              </p>
              {effectiveSlides.length > 1 && (
                <div className="flex items-center gap-1.5 pt-1" role="tablist" aria-label="Pilih foto sekolah">
                  {effectiveSlides.map((slide, idx) => {
                    const isActive = idx === safeSlideIndex;
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-label={`Tampilkan foto ${idx + 1}`}
                        onClick={() => setActiveSlideIndex(idx)}
                        className={`h-1.5 rounded-full transition-all cursor-pointer ${
                          isActive ? 'w-6 bg-white' : 'w-1.5 bg-white/45 hover:bg-white/75'
                        }`}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        </div>

        {/* Full-width 4-column Colorful Highlights Strip */}
        <section id="fitur" className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              icon: ClipboardCheck,
              title: 'Absensi Harian Cepat',
              desc: 'Satu klik Hadir Semua, catatan sakit/izin/alpa, dan rekap persentase otomatis.',
              cardClass:
                'bg-gradient-to-br from-emerald-50 to-teal-50/70 dark:from-emerald-950/50 dark:to-teal-950/25 border-emerald-200/80 dark:border-emerald-800/60',
              iconBg: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white',
            },
            {
              icon: BookOpenCheck,
              title: 'Nilai Formatif & Sumatif',
              desc: 'Matriks per Tujuan Pembelajaran, bobot kustom, deskripsi capaian & status KKTP.',
              cardClass:
                'bg-gradient-to-br from-indigo-50 to-violet-50/70 dark:from-indigo-950/50 dark:to-violet-950/25 border-indigo-200/80 dark:border-indigo-800/60',
              iconBg: 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white',
            },
            {
              icon: CheckCircle2,
              title: 'Jurnal & Refleksi Guru',
              desc: 'Catat materi, kendala, refleksi tiga bagian, tindak lanjut, dan tautan bahan ajar.',
              cardClass:
                'bg-gradient-to-br from-amber-50 to-orange-50/70 dark:from-amber-950/50 dark:to-orange-950/25 border-amber-200/80 dark:border-amber-800/60',
              iconBg: 'bg-gradient-to-br from-amber-500 to-orange-500 text-white',
            },
            {
              icon: Printer,
              title: 'Mesin Cetak F4 Presisi',
              desc: 'Pratinjau 215mm × 330mm dengan atur margin, kop surat, skala, dan tanda tangan.',
              cardClass:
                'bg-gradient-to-br from-sky-50 to-cyan-50/70 dark:from-sky-950/50 dark:to-cyan-950/25 border-sky-200/80 dark:border-sky-800/60',
              iconBg: 'bg-gradient-to-br from-sky-500 to-cyan-600 text-white',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className={`border rounded-2xl p-5 space-y-3 transition-transform hover:-translate-y-0.5 ${item.cardClass}`}
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shadow-sm ${item.iconBg}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            );
          })}
        </section>

        {/* Demo Quick Switcher */}
        <section
          id="demo-akses"
          className="mt-10 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Coba Instan dengan Data Contoh
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Mode pratinjau lokal memuat 10 siswa, 3 TP, nilai formatif/sumatif, absensi 5 hari,
                dan 3 jurnal mengajar.
              </p>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {demoUsers.length} akun demo tersedia
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {demoCards.map((card) => (
              <button
                key={card.uid}
                onClick={() => onEnterDemo(card.uid)}
                className={`text-left p-4 rounded-xl border transition-all hover:-translate-y-0.5 cursor-pointer flex items-center gap-3.5 ${card.accent}`}
              >
                <img
                  src={card.avatar}
                  alt={card.name}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover shrink-0 bg-slate-200 dark:bg-slate-700 ring-2 ring-white dark:ring-slate-800"
                />
                <div className="min-w-0 flex-1">
                  <div className={`text-[11px] font-bold ${card.labelColor}`}>
                    {card.label}
                  </div>
                  <div className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                    {card.name}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                    {card.meta}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        </section>

        {/* Editable Developer Profile Section */}
        <div className="mt-10">
          <DeveloperCard settings={settings} />
        </div>

        {/* F4 Highlight Footer Info */}
        <section
          id="cetak-f4"
          className="mt-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-t border-indigo-200/60 dark:border-slate-800 pt-6 text-xs text-slate-600 dark:text-slate-400"
        >
          <p>© 2026 EduLog Pro · Administrasi Guru Terpadu untuk Sekolah Indonesia.</p>
          <div className="flex items-center gap-3">
            <span>Ukuran Kertas F4 (215mm × 330mm)</span>
            <span aria-hidden="true">·</span>
            <span>Auto-Save Offline Aktif</span>
          </div>
        </section>
      </main>
    </div>
  );
}
