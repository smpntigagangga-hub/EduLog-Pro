import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PWAInstallButton } from './PWAInstallButton';
import {
  LayoutDashboard,
  Users,
  ClipboardCheck,
  GraduationCap,
  BookOpenText,
  Settings2,
  FolderKanban,
  FileSpreadsheet,
  ShieldAlert,
  HeartHandshake,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  Printer,
  LogOut,
  Plus,
  Wifi,
  WifiOff,
  Cloud,
  HardDrive,
  Activity,
  RotateCcw,
} from 'lucide-react';
import type { NavTab, SchoolClass, Semester, UserProfile } from '../types/edulog';

interface LayoutShellProps {
  user: UserProfile;
  mode: 'cloud' | 'demo';
  online: boolean;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  activeSemester: Semester;
  onSemesterChange: (sem: Semester) => void;
  classes: SchoolClass[];
  selectedClassId: string;
  onSelectClassId: (id: string) => void;
  darkMode: boolean;
  onToggleDark: () => void;
  onQuickAction: (action: 'attendance' | 'journal') => void;
  onSignOut: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  short: string;
  icon: typeof LayoutDashboard;
  iconColor: string;
  activeBg: string;
  mobileActive: string;
  roles?: Array<'admin' | 'guru' | 'bk'>;
}> = [
  {
    id: 'dashboard',
    label: 'Beranda',
    short: 'Beranda',
    icon: LayoutDashboard,
    iconColor: 'text-indigo-500 dark:text-indigo-400',
    activeBg: 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm',
    mobileActive: 'text-indigo-600 dark:text-indigo-400',
    roles: ['admin', 'guru'],
  },
  {
    id: 'classes',
    label: 'Kelas & Siswa',
    short: 'Kelas',
    icon: Users,
    iconColor: 'text-sky-500 dark:text-sky-400',
    activeBg: 'bg-gradient-to-r from-sky-500 to-cyan-600 text-white shadow-sm',
    mobileActive: 'text-sky-600 dark:text-sky-400',
    roles: ['admin', 'guru'],
  },
  {
    id: 'attendance',
    label: 'Kehadiran',
    short: 'Absensi',
    icon: ClipboardCheck,
    iconColor: 'text-emerald-500 dark:text-emerald-400',
    activeBg: 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-sm',
    mobileActive: 'text-emerald-600 dark:text-emerald-400',
    roles: ['admin', 'guru'],
  },
  {
    id: 'grades',
    label: 'Nilai & TP',
    short: 'Nilai',
    icon: GraduationCap,
    iconColor: 'text-violet-500 dark:text-violet-400',
    activeBg: 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-sm',
    mobileActive: 'text-violet-600 dark:text-violet-400',
    roles: ['admin', 'guru'],
  },
  {
    id: 'journals',
    label: 'Jurnal & Refleksi',
    short: 'Jurnal',
    icon: BookOpenText,
    iconColor: 'text-amber-500 dark:text-amber-400',
    activeBg: 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm',
    mobileActive: 'text-amber-600 dark:text-amber-400',
    roles: ['admin', 'guru'],
  },
  {
    id: 'bk',
    label: 'Bimbingan Konseling',
    short: 'BK',
    icon: HeartHandshake,
    iconColor: 'text-rose-500 dark:text-rose-400',
    activeBg: 'bg-gradient-to-r from-rose-500 to-pink-600 text-white shadow-sm',
    mobileActive: 'text-rose-600 dark:text-rose-400',
    roles: ['admin', 'bk'],
  },
  {
    id: 'settings',
    label: 'Kop Surat & Backup',
    short: 'Kop',
    icon: Settings2,
    iconColor: 'text-teal-500 dark:text-teal-400',
    activeBg: 'bg-gradient-to-r from-teal-500 to-emerald-600 text-white shadow-sm',
    mobileActive: 'text-teal-600 dark:text-teal-400',
    roles: ['admin', 'guru', 'bk'],
  },
  {
    id: 'administrasi',
    label: 'Administrasi Guru',
    short: 'Administ.',
    icon: FolderKanban,
    iconColor: 'text-cyan-600 dark:text-cyan-400',
    activeBg: 'bg-gradient-to-r from-cyan-600 to-indigo-600 text-white shadow-sm',
    mobileActive: 'text-cyan-600 dark:text-cyan-400',
    roles: ['admin', 'guru', 'bk'],
  },
  {
    id: 'rapot',
    label: 'Nilai Rapot',
    short: 'Rapot',
    icon: FileSpreadsheet,
    iconColor: 'text-lime-600 dark:text-lime-400',
    activeBg: 'bg-gradient-to-r from-lime-600 to-emerald-600 text-white shadow-sm',
    mobileActive: 'text-lime-600 dark:text-lime-400',
    roles: ['admin', 'guru'],
  },
  {
    id: 'cetak',
    label: 'Cetak',
    short: 'Cetak',
    icon: Printer,
    iconColor: 'text-sky-600 dark:text-sky-400',
    activeBg: 'bg-gradient-to-r from-sky-600 to-indigo-600 text-white shadow-sm',
    mobileActive: 'text-sky-600 dark:text-sky-400',
    roles: ['admin', 'guru', 'bk'],
  },
  {
    id: 'storage_summary',
    label: 'Ringkasan',
    short: 'Ringkas',
    icon: Activity,
    iconColor: 'text-blue-600 dark:text-blue-400',
    activeBg: 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm',
    mobileActive: 'text-blue-600 dark:text-blue-400',
    roles: ['admin', 'guru'],
  },
  {
    id: 'reset_data',
    label: 'Reset',
    short: 'Reset',
    icon: RotateCcw,
    iconColor: 'text-rose-600 dark:text-rose-400',
    activeBg: 'bg-gradient-to-r from-rose-600 to-red-600 text-white shadow-sm',
    mobileActive: 'text-rose-600 dark:text-rose-400',
    roles: ['admin', 'guru'],
  },
  {
    id: 'admin',
    label: 'Panel Admin',
    short: 'Admin',
    icon: ShieldAlert,
    iconColor: 'text-fuchsia-500 dark:text-fuchsia-400',
    activeBg: 'bg-gradient-to-r from-fuchsia-600 to-indigo-600 text-white shadow-sm',
    mobileActive: 'text-fuchsia-600 dark:text-fuchsia-400',
    roles: ['admin'],
  },
];

export function LayoutShell({
  user,
  mode,
  online,
  activeTab,
  onSelectTab,
  activeSemester,
  onSemesterChange,
  classes,
  selectedClassId,
  onSelectClassId,
  darkMode,
  onToggleDark,
  onQuickAction,
  onSignOut,
  children,
}: LayoutShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);

  const orderedClasses = [...classes].sort((a, b) => {
    const aMatch = a.semester === activeSemester ? 0 : 1;
    const bMatch = b.semester === activeSemester ? 0 : 1;
    return aMatch - bMatch || a.name.localeCompare(b.name, 'id');
  });

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.roles || item.roles.includes(user.role),
  );
  const mobileBottomItems = visibleItems.slice(0, 5);
  const activeItem = visibleItems.find((i) => i.id === activeTab) || visibleItems[0];

  const renderAvatar = (size = 'w-9 h-9') => {
    if (user.avatarUrl) {
      return (
        <img
          src={user.avatarUrl}
          alt={user.fullName}
          referrerPolicy="no-referrer"
          className={`${size} rounded-xl object-cover shrink-0 bg-indigo-100 dark:bg-indigo-900/40`}
        />
      );
    }
    const initials = user.fullName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0])
      .join('')
      .toUpperCase();
    return (
      <div
        className={`${size} rounded-xl bg-indigo-600 text-white font-bold text-xs flex items-center justify-center shrink-0`}
      >
        {initials || 'G'}
      </div>
    );
  };

  return (
    <div className="min-h-screen flex edulog-canvas text-slate-900 dark:text-slate-100">
      {/* Desktop / Tablet Sidebar */}
      <aside
        className={`no-print hidden md:flex flex-col border-r border-indigo-200/60 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[74px]' : 'w-64'
        } sticky top-0 h-screen z-20`}
      >
        <div className="h-1 w-full bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-500 shrink-0" />
        {/* Brand row */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
          {!collapsed && (
            <span className="font-display text-lg font-extrabold tracking-tight bg-gradient-to-r from-indigo-600 via-violet-600 to-emerald-600 dark:from-indigo-400 dark:via-sky-400 dark:to-emerald-400 bg-clip-text text-transparent whitespace-nowrap truncate">
              EduLog Pro
            </span>
          )}
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 dark:hover:text-white hover:bg-indigo-50 dark:hover:bg-slate-800 transition-colors cursor-pointer mx-auto"
            aria-label={collapsed ? 'Perluas menu samping' : 'Perkecil menu samping'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? item.activeBg
                    : 'text-slate-600 dark:text-slate-300 hover:bg-indigo-50/70 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
                } ${collapsed ? 'justify-center px-0' : ''}`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : item.iconColor}`} />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Bottom User Card */}
        <div className="p-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          {!collapsed ? (
            <div className="flex items-center gap-3 px-2 py-1.5">
              {renderAvatar('w-9 h-9')}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {user.fullName}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {user.role === 'admin'
                    ? 'Administrator'
                    : user.role === 'bk'
                      ? 'Guru Bimbingan Konseling'
                      : user.subject || 'Guru Mapel'}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex justify-center py-1">{renderAvatar('w-9 h-9')}</div>
          )}
          <button
            onClick={onSignOut}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer ${
              collapsed ? 'justify-center px-0' : ''
            }`}
            title="Keluar"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Keluar</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      <AnimatePresence>
        {drawerOpen && (
          <div className="no-print md:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.2 }}
              className="relative z-10 w-72 max-w-[82vw] bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800 shadow-xl"
            >
              <div className="h-1 w-full bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-500" />
              <div className="h-16 px-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
                <span className="font-display text-lg font-extrabold bg-gradient-to-r from-indigo-600 via-violet-600 to-emerald-600 dark:from-indigo-400 dark:via-sky-400 dark:to-emerald-400 bg-clip-text text-transparent">
                  EduLog Pro
                </span>
                <button
                  onClick={() => setDrawerOpen(false)}
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Tutup menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto p-3 space-y-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        onSelectTab(item.id);
                        setDrawerOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                        active
                          ? item.activeBg
                          : 'text-slate-700 dark:text-slate-300 hover:bg-indigo-50/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${active ? 'text-white' : item.iconColor}`} />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
              <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="flex items-center gap-3">
                  {renderAvatar('w-10 h-10')}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {user.fullName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {user.email}
                    </div>
                  </div>
                </div>
                <button
                  onClick={onSignOut}
                  className="w-full py-2.5 px-3 rounded-xl text-sm font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Keluar Akun
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="no-print sticky top-0 z-10 border-b border-indigo-200/60 dark:border-slate-800 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md">
          <div className="h-1 w-full bg-gradient-to-r from-indigo-500 via-sky-500 via-emerald-500 to-amber-400 md:hidden" />
          <div className="h-16 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              className="md:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Buka navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                {activeItem.label}
              </h1>
              <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  {mode === 'cloud' ? <Cloud className="w-3 h-3 text-indigo-500" /> : <HardDrive className="w-3 h-3 text-amber-500" />}
                  {mode === 'cloud' ? 'Cloud Firestore' : 'Mode Demo Lokal'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  {online ? <Wifi className="w-3 h-3 text-emerald-500" /> : <WifiOff className="w-3 h-3 text-rose-500" />}
                  {online ? 'Terhubung' : 'Offline (draf lokal)'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Persistent Global Semester Switcher (Ganjil / Genap) */}
            <div
              className="inline-flex items-center p-0.5 sm:p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700"
              role="group"
              aria-label="Pilih semester aktif"
            >
              {(['Ganjil', 'Genap'] as Semester[]).map((sem) => {
                const isActive = activeSemester === sem;
                return (
                  <button
                    key={sem}
                    type="button"
                    onClick={() => onSemesterChange(sem)}
                    className={`px-2 sm:px-3 py-1 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                      isActive
                        ? sem === 'Ganjil'
                          ? 'bg-sky-600 text-white shadow-xs'
                          : 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
                    }`}
                    title={`Fokus ke Semester ${sem}`}
                  >
                    <span className="hidden lg:inline">Semester </span>
                    {sem}
                  </button>
                );
              })}
            </div>

            {orderedClasses.length > 0 &&
              user.role !== 'bk' &&
              activeTab !== 'admin' &&
              activeTab !== 'settings' &&
              activeTab !== 'bk' && (
                <select
                  value={selectedClassId}
                  onChange={(e) => onSelectClassId(e.target.value)}
                  aria-label="Pilih kelas aktif"
                  className="max-w-[125px] sm:max-w-[205px] px-2 sm:px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 truncate"
                >
                  {orderedClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.subject} ({c.semester})
                    </option>
                  ))}
                </select>
              )}

            <PWAInstallButton compact />

            <button
              onClick={onToggleDark}
              className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Ubah tema"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
            </button>
          </div>
          </div>
        </header>

        {/* Main View Area */}
        <main className="flex-1 p-4 sm:p-6 pb-24 md:pb-8 max-w-[1440px] w-full mx-auto">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
          >
            {children}
          </motion.div>
        </main>
      </div>

      {/* Mobile Floating Quick Action Button (teachers/admin only) */}
      {user.role !== 'bk' && (
        <div className="no-print md:hidden fixed right-4 bottom-[76px] z-30 flex flex-col items-end gap-2">
          <AnimatePresence>
            {fabOpen && (
              <>
                <motion.button
                  initial={{ opacity: 0, y: 10, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.9 }}
                  onClick={() => {
                    setFabOpen(false);
                    onQuickAction('attendance');
                  }}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-lg cursor-pointer"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  Input Kehadiran
                </motion.button>
                <motion.button
                  initial={{ opacity: 0, y: 10, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.9 }}
                  onClick={() => {
                    setFabOpen(false);
                    onQuickAction('journal');
                  }}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-semibold shadow-lg cursor-pointer"
                >
                  <BookOpenText className="w-3.5 h-3.5" />
                  Tambah Jurnal
                </motion.button>
              </>
            )}
          </AnimatePresence>
          <button
            onClick={() => setFabOpen((o) => !o)}
            className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-sky-600 text-white shadow-lg flex items-center justify-center transition-transform cursor-pointer"
            aria-label="Aksi cepat"
          >
            <Plus className={`w-5 h-5 transition-transform ${fabOpen ? 'rotate-45' : ''}`} />
          </button>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className={`no-print md:hidden fixed bottom-0 inset-x-0 z-20 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-indigo-200/60 dark:border-slate-800 grid ${
          mobileBottomItems.length === 2 ? 'grid-cols-2' : 'grid-cols-5'
        }`}
      >
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[10px] font-semibold cursor-pointer ${
                active ? item.mobileActive : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.short}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
