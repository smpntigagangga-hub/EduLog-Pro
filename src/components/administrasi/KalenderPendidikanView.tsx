import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CalendarDays,
  Plus,
  Pencil,
  Trash2,
  Upload,
  Download,
  CheckCircle2,
  History,
  Save,
  X,
  Lock,
  Filter,
  Sparkles,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import {
  createSafeId,
  formatDateIndo,
  getTodayYmd,
  type CalendarAnalysisRecord,
  type CalendarCalculationConfig,
  type CalendarEvent,
  type CalendarEventCategory,
  type DocumentRevision,
  type SchoolCalendar,
  type Semester,
  type TeacherCalendarEvent,
  type UserProfile,
} from '../../types/edulog';
import {
  ANALYSIS_STATUS_META,
  DEFAULT_CALC_CONFIG,
} from '../../utils/calendarAnalyzerEngine';
import { CalendarAnalysisDashboard } from './CalendarAnalysisDashboard';
import { CalendarAnalyzerModal } from './CalendarAnalyzerModal';
import {
  CALENDAR_CATEGORY_META,
  formatMonthKeyIndo,
  INDO_DAYS,
  resolveSchoolId,
} from '../../utils/adminCalc';
import {
  exportCalendarExcel,
  parseCalendarImportFile,
} from '../../utils/adminExport';

interface KalenderPendidikanViewProps {
  user: UserProfile;
  mode: 'cloud' | 'demo';
  calendars: SchoolCalendar[];
  analyses: CalendarAnalysisRecord[];
  personalEvents: TeacherCalendarEvent[];
  revisions: DocumentRevision[];
  activeSemester?: Semester;
  onSemesterChange?: (sem: Semester) => void;
  onSaveCalendar: (cal: SchoolCalendar, revisionSummary: string) => Promise<void>;
  onDeleteCalendar: (cal: SchoolCalendar) => Promise<void>;
  onSaveAnalysis: (record: CalendarAnalysisRecord) => Promise<boolean | void | { ok: boolean; error?: string }>;
  onApproveAnalysis: (
    record: CalendarAnalysisRecord,
    targetSemester: Semester,
    startDate: string,
    endDate: string,
    previousCalendar: SchoolCalendar | null,
  ) => Promise<boolean | void | { ok: boolean; error?: string }>;
  onDeleteAnalysis: (id: string, storagePath?: string, localFileId?: string) => Promise<void>;
  onSavePersonalEvent: (ev: TeacherCalendarEvent) => Promise<void>;
  onDeletePersonalEvent: (id: string) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

export function KalenderPendidikanView({
  user,
  mode,
  calendars,
  analyses,
  personalEvents,
  revisions,
  activeSemester,
  onSemesterChange,
  onSaveCalendar,
  onDeleteCalendar,
  onSaveAnalysis,
  onApproveAnalysis,
  onDeleteAnalysis,
  onSavePersonalEvent,
  onDeletePersonalEvent,
  notify,
}: KalenderPendidikanViewProps) {
  const isAdmin = user.role === 'admin';
  const schoolId = resolveSchoolId(user);
  const fileRef = useRef<HTMLInputElement>(null);

  const sortedCalendars = useMemo(
    () =>
      [...calendars]
        .filter((c) => isAdmin || c.status === 'published')
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [calendars, isAdmin],
  );
  const [localSemester, setLocalSemester] = useState<Semester>(
    sortedCalendars[0]?.semester || 'Ganjil',
  );
  const currentSemester: Semester = activeSemester || localSemester;
  const ganjilCalendars = useMemo(
    () => sortedCalendars.filter((c) => c.semester === 'Ganjil'),
    [sortedCalendars],
  );
  const genapCalendars = useMemo(
    () => sortedCalendars.filter((c) => c.semester === 'Genap'),
    [sortedCalendars],
  );
  const semesterCalendars = currentSemester === 'Ganjil' ? ganjilCalendars : genapCalendars;
  const [selectedCalId, setSelectedCalId] = useState<string>(sortedCalendars[0]?.id || '');
  const activeCalendar =
    semesterCalendars.find((c) => c.id === selectedCalId) || semesterCalendars[0] || null;

  const handleSelectSemester = (sem: Semester) => {
    setLocalSemester(sem);
    onSemesterChange?.(sem);
    const list = sem === 'Ganjil' ? ganjilCalendars : genapCalendars;
    setSelectedCalId(list[0]?.id || '');
  };

  const sortedAnalyses = useMemo(
    () => [...analyses].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [analyses],
  );
  const [analyzerOpen, setAnalyzerOpen] = useState(false);
  const [editingAnalysis, setEditingAnalysis] = useState<CalendarAnalysisRecord | null>(null);
  const [previewCalcConfig, setPreviewCalcConfig] = useState<CalendarCalculationConfig>(
    activeCalendar?.calcConfig || DEFAULT_CALC_CONFIG,
  );

  const [viewMode, setViewMode] = useState<'list' | 'monthly' | 'analysis' | 'history'>('list');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | CalendarEventCategory>('ALL');
  const [monthFilter, setMonthFilter] = useState('');

  // Calendar meta modal (Admin)
  const [calModalOpen, setCalModalOpen] = useState(false);
  const [calAcademicYear, setCalAcademicYear] = useState('2026/2027');
  const [calSemester, setCalSemester] = useState<Semester>('Ganjil');
  const [calStart, setCalStart] = useState('2026-07-13');
  const [calEnd, setCalEnd] = useState('2026-12-18');
  const [calSchoolDays, setCalSchoolDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [calChangeSummary, setCalChangeSummary] = useState('');
  const [editingCalMeta, setEditingCalMeta] = useState(false);

  // Official event modal (Admin)
  const [evModalOpen, setEvModalOpen] = useState(false);
  const [editingOfficialEv, setEditingOfficialEv] = useState<CalendarEvent | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evCat, setEvCat] = useState<CalendarEventCategory>('kegiatan_sekolah');
  const [evStart, setEvStart] = useState(getTodayYmd());
  const [evEnd, setEvEnd] = useState(getTodayYmd());
  const [evAffects, setEvAffects] = useState(false);
  const [evDesc, setEvDesc] = useState('');

  // Personal event modal (All teachers + Admin)
  const [personalModalOpen, setPersonalModalOpen] = useState(false);
  const [editingPersonal, setEditingPersonal] = useState<TeacherCalendarEvent | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pCat, setPCat] = useState<CalendarEventCategory>('pribadi');
  const [pStart, setPStart] = useState(getTodayYmd());
  const [pEnd, setPEnd] = useState(getTodayYmd());
  const [pDesc, setPDesc] = useState('');

  const openNewCalendar = () => {
    setEditingCalMeta(false);
    setCalAcademicYear('2026/2027');
    setCalSemester(currentSemester);
    setCalStart(currentSemester === 'Genap' ? '2027-01-04' : '2026-07-13');
    setCalEnd(currentSemester === 'Genap' ? '2027-06-18' : '2026-12-18');
    setCalSchoolDays([1, 2, 3, 4, 5]);
    setCalChangeSummary(`Pembuatan kalender pendidikan Semester ${currentSemester}`);
    setCalModalOpen(true);
  };

  const openEditCalendarMeta = () => {
    if (!activeCalendar) return;
    setEditingCalMeta(true);
    setCalAcademicYear(activeCalendar.academicYear);
    setCalSemester(activeCalendar.semester);
    setCalStart(activeCalendar.startDate);
    setCalEnd(activeCalendar.endDate);
    setCalSchoolDays(activeCalendar.schoolDays.length > 0 ? activeCalendar.schoolDays : [1, 2, 3, 4, 5]);
    setCalChangeSummary('');
    setCalModalOpen(true);
  };

  const handleSaveCalMeta = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (calEnd < calStart) {
      notify('warning', 'Tanggal akhir semester tidak boleh sebelum tanggal awal.');
      return;
    }
    if (calSchoolDays.length === 0) {
      notify('warning', 'Pilih minimal satu hari belajar sekolah.');
      return;
    }
    const now = new Date().toISOString();
    const sortedDays = [...calSchoolDays].sort((a, b) => a - b);
    const summary = calChangeSummary.trim() || (editingCalMeta ? 'Pembaruan periode kalender' : 'Pembuatan kalender awal');

    if (editingCalMeta && activeCalendar) {
      const updated: SchoolCalendar = {
        ...activeCalendar,
        academicYear: calAcademicYear.trim(),
        semester: calSemester,
        startDate: calStart,
        endDate: calEnd,
        schoolDays: sortedDays,
        version: activeCalendar.version + 1,
        changeSummary: summary,
        updatedByUid: user.uid,
        updatedByName: user.fullName,
        updatedAt: now,
      };
      await onSaveCalendar(updated, summary);
    } else {
      const newCal: SchoolCalendar = {
        id: createSafeId('cal'),
        schoolId,
        schoolName: user.schoolName,
        academicYear: calAcademicYear.trim(),
        semester: calSemester,
        startDate: calStart,
        endDate: calEnd,
        schoolDays: sortedDays,
        status: 'draft',
        version: 1,
        changeSummary: summary,
        events: [],
        updatedByUid: user.uid,
        updatedByName: user.fullName,
        createdAt: now,
        updatedAt: now,
      };
      await onSaveCalendar(newCal, summary);
      setSelectedCalId(newCal.id);
    }
    setCalModalOpen(false);
  };

  const handleTogglePublish = async () => {
    if (!isAdmin || !activeCalendar) return;
    const nextStatus = activeCalendar.status === 'published' ? 'draft' : 'published';
    const summary =
      nextStatus === 'published'
        ? `Menerbitkan kalender resmi versi ${activeCalendar.version + 1}`
        : `Mengembalikan kalender ke draf (v${activeCalendar.version + 1})`;
    await onSaveCalendar(
      {
        ...activeCalendar,
        status: nextStatus,
        version: activeCalendar.version + 1,
        changeSummary: summary,
        updatedByUid: user.uid,
        updatedByName: user.fullName,
        updatedAt: new Date().toISOString(),
      },
      summary,
    );
  };

  const openAddOfficialEvent = () => {
    setEditingOfficialEv(null);
    setEvTitle('');
    setEvCat('kegiatan_sekolah');
    setEvStart(activeCalendar?.startDate || getTodayYmd());
    setEvEnd(activeCalendar?.startDate || getTodayYmd());
    setEvAffects(false);
    setEvDesc('');
    setEvModalOpen(true);
  };

  const openEditOfficialEvent = (ev: CalendarEvent) => {
    setEditingOfficialEv(ev);
    setEvTitle(ev.title);
    setEvCat(ev.category);
    setEvStart(ev.startDate);
    setEvEnd(ev.endDate);
    setEvAffects(ev.affectsEffectiveWeek);
    setEvDesc(ev.description || '');
    setEvModalOpen(true);
  };

  const handleSubmitOfficialEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !activeCalendar || !evTitle.trim()) return;
    if (evEnd < evStart) {
      notify('warning', 'Tanggal selesai tidak boleh sebelum tanggal mulai.');
      return;
    }
    const evObj: CalendarEvent = {
      id: editingOfficialEv?.id || createSafeId('ev'),
      title: evTitle.trim().slice(0, 140),
      category: evCat,
      startDate: evStart,
      endDate: evEnd,
      affectsEffectiveWeek: evAffects,
      description: evDesc.trim().slice(0, 300),
    };
    const nextEvents = editingOfficialEv
      ? activeCalendar.events.map((item) => (item.id === evObj.id ? evObj : item))
      : [...activeCalendar.events, evObj];
    if (nextEvents.length > 150) {
      notify('warning', 'Maksimal 150 agenda per dokumen kalender semester.');
      return;
    }
    const summary = editingOfficialEv
      ? `Mengubah agenda resmi: ${evObj.title}`
      : `Menambah agenda resmi: ${evObj.title}`;
    await onSaveCalendar(
      {
        ...activeCalendar,
        events: nextEvents.sort((a, b) => a.startDate.localeCompare(b.startDate)),
        version: activeCalendar.version + 1,
        changeSummary: summary,
        updatedByUid: user.uid,
        updatedByName: user.fullName,
        updatedAt: new Date().toISOString(),
      },
      summary,
    );
    setEvModalOpen(false);
  };

  const handleDeleteOfficialEvent = async (ev: CalendarEvent) => {
    if (!isAdmin || !activeCalendar) return;
    const nextEvents = activeCalendar.events.filter((item) => item.id !== ev.id);
    const summary = `Menghapus agenda resmi: ${ev.title}`;
    await onSaveCalendar(
      {
        ...activeCalendar,
        events: nextEvents,
        version: activeCalendar.version + 1,
        changeSummary: summary,
        updatedByUid: user.uid,
        updatedByName: user.fullName,
        updatedAt: new Date().toISOString(),
      },
      summary,
    );
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isAdmin || !activeCalendar) return;
    try {
      const parsed = await parseCalendarImportFile(file);
      if (parsed.length === 0) {
        notify('warning', 'Tidak ada baris agenda valid. Pastikan kolom tanggal (YYYY-MM-DD) dan judul terisi.');
        return;
      }
      const combined = [...activeCalendar.events, ...parsed].slice(0, 150);
      const summary = `Impor ${parsed.length} agenda dari berkas ${file.name}`;
      await onSaveCalendar(
        {
          ...activeCalendar,
          events: combined.sort((a, b) => a.startDate.localeCompare(b.startDate)),
          version: activeCalendar.version + 1,
          changeSummary: summary,
          updatedByUid: user.uid,
          updatedByName: user.fullName,
          updatedAt: new Date().toISOString(),
        },
        summary,
      );
      notify('success', `${parsed.length} agenda berhasil diimpor ke kalender resmi.`);
    } catch (err) {
      console.error(err);
      notify('error', 'Gagal membaca berkas Excel/CSV kalender.');
    }
  };

  const openAddPersonal = () => {
    setEditingPersonal(null);
    setPTitle('');
    setPCat('pribadi');
    setPStart(getTodayYmd());
    setPEnd(getTodayYmd());
    setPDesc('');
    setPersonalModalOpen(true);
  };

  const handleSubmitPersonal = async (e: FormEvent) => {
    e.preventDefault();
    if (!pTitle.trim()) return;
    if (pEnd < pStart) {
      notify('warning', 'Tanggal selesai tidak boleh sebelum tanggal mulai.');
      return;
    }
    const now = new Date().toISOString();
    const obj: TeacherCalendarEvent = editingPersonal
      ? {
          ...editingPersonal,
          title: pTitle.trim().slice(0, 160),
          category: pCat,
          startDate: pStart,
          endDate: pEnd,
          description: pDesc.trim().slice(0, 500),
          updatedAt: now,
        }
      : {
          id: createSafeId('pev'),
          ownerId: user.uid,
          schoolId,
          academicYear: activeCalendar?.academicYear || '2026/2027',
          semester: activeCalendar?.semester || 'Ganjil',
          title: pTitle.trim().slice(0, 160),
          category: pCat,
          startDate: pStart,
          endDate: pEnd,
          description: pDesc.trim().slice(0, 500),
          createdAt: now,
          updatedAt: now,
        };
    await onSavePersonalEvent(obj);
    setPersonalModalOpen(false);
  };

  const mergedEvents = useMemo(() => {
    const off = (activeCalendar?.events || []).map((ev) => ({
      ...ev,
      source: 'official' as const,
    }));
    const pers = personalEvents
      .filter(
        (ev) =>
          !activeCalendar ||
          (ev.academicYear === activeCalendar.academicYear &&
            ev.semester === activeCalendar.semester),
      )
      .map((ev) => ({
        id: ev.id,
        title: ev.title,
        category: ev.category,
        startDate: ev.startDate,
        endDate: ev.endDate,
        affectsEffectiveWeek: false,
        description: ev.description,
        source: 'personal' as const,
        raw: ev,
      }));
    return [...off, ...pers]
      .filter((ev) => categoryFilter === 'ALL' || ev.category === categoryFilter)
      .filter((ev) => !monthFilter || ev.startDate.startsWith(monthFilter) || ev.endDate.startsWith(monthFilter))
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
  }, [activeCalendar, personalEvents, categoryFilter, monthFilter]);

  const eventsByMonth = useMemo(() => {
    const map = new Map<string, typeof mergedEvents>();
    mergedEvents.forEach((ev) => {
      const mk = ev.startDate.slice(0, 7);
      const list = map.get(mk) || [];
      list.push(ev);
      map.set(mk, list);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [mergedEvents]);

  const calRevisions = useMemo(
    () =>
      revisions
        .filter((r) => r.docType === 'kalender' && (!activeCalendar || r.docId === activeCalendar.id))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [revisions, activeCalendar],
  );

  return (
    <div className="space-y-5">
      {/* Header Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CalendarDays className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                Kalender Pendidikan Bersama
              </h2>
              {activeCalendar && (
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                    activeCalendar.status === 'published'
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                  }`}
                >
                  {activeCalendar.status === 'published' ? 'Resmi Diterbitkan' : 'Draf'} · v{activeCalendar.version}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isAdmin
                ? `Sebagai Admin Sekolah ${user.schoolName}, Anda memiliki kendali penuh untuk meninjau dan mengesahkan kalender resmi sekolah Anda sendiri (terpisah dari sekolah lain).`
                : 'Kalender Pendidikan resmi dikelola dan disahkan langsung oleh Admin Sekolah Anda. Guru Mapel & BK hanya dapat melihat dan mengunduh.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              {([
                { sem: 'Ganjil' as Semester, count: ganjilCalendars.length },
                { sem: 'Genap' as Semester, count: genapCalendars.length },
              ]).map(({ sem, count }) => {
                const isActive = currentSemester === sem;
                return (
                  <button
                    key={sem}
                    type="button"
                    onClick={() => handleSelectSemester(sem)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
                    }`}
                  >
                    <span>{sem}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-200/80 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
            {semesterCalendars.length > 1 && (
              <select
                value={activeCalendar?.id || ''}
                onChange={(e) => setSelectedCalId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
              >
                {semesterCalendars.map((c) => (
                  <option key={c.id} value={c.id}>
                    TA {c.academicYear} · {c.semester} (v{c.version})
                  </option>
                ))}
              </select>
            )}
            {isAdmin && (
              <>
                <button
                  onClick={() => {
                    setEditingAnalysis(null);
                    setAnalyzerOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  AI Calendar Analyzer
                </button>
                <button
                  onClick={openNewCalendar}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Kalender Baru
                </button>
                <button
                  onClick={openAddPersonal}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agenda Pribadi
                </button>
              </>
            )}
          </div>
        </div>

        {/* Per-Semester Calendar Switcher & Delete (Ganjil / Genap) */}
        {sortedCalendars.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            {([
              { sem: 'Ganjil' as Semester, list: ganjilCalendars },
              { sem: 'Genap' as Semester, list: genapCalendars },
            ]).map(({ sem, list }) => (
              <div
                key={sem}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300 px-1">
                  <span>Semester {sem}</span>
                  <span className="font-mono text-slate-400">{list.length} kalender</span>
                </div>
                {list.length === 0 ? (
                  <div className="text-[11px] text-slate-400 italic px-1 py-1">
                    Belum ada kalender Semester {sem}.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {list.map((c) => {
                      const isActive = activeCalendar?.id === c.id;
                      return (
                        <div
                          key={c.id}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                            isActive
                              ? 'bg-white dark:bg-slate-900 border-sky-400 dark:border-sky-500 shadow-xs'
                              : 'bg-white/70 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-900'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setLocalSemester(sem);
                              onSemesterChange?.(sem);
                              setSelectedCalId(c.id);
                            }}
                            className="flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-slate-900 dark:text-white truncate">
                                TA {c.academicYear} · v{c.version}
                              </span>
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                                  c.status === 'published'
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                }`}
                              >
                                {c.status === 'published' ? 'Resmi' : 'Draf'}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-500 truncate mt-0.5">
                              {formatDateIndo(c.startDate)} – {formatDateIndo(c.endDate)} · {c.events.length} agenda
                            </div>
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => void onDeleteCalendar(c)}
                              className="inline-flex items-center gap-1 shrink-0 px-2 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-[11px] font-semibold cursor-pointer"
                              title={`Hapus kalender TA ${c.academicYear} Semester ${c.semester}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Hapus</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {activeCalendar ? (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-300">
              <span>
                <strong>Periode:</strong> {formatDateIndo(activeCalendar.startDate)} – {formatDateIndo(activeCalendar.endDate)}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong>Hari Belajar:</strong>{' '}
                {activeCalendar.schoolDays
                  .map((d) => INDO_DAYS.find((x) => x.id === d)?.short)
                  .filter(Boolean)
                  .join(', ')}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong>Diperbarui:</strong> {formatDateIndo(activeCalendar.updatedAt)} ({activeCalendar.updatedByName})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isAdmin && (
                <>
                  <button
                    onClick={openEditCalendarMeta}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Pengaturan Periode
                  </button>
                  <button
                    onClick={openAddOfficialEvent}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Agenda Resmi
                  </button>
                  <button
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" /> Impor Excel/CSV
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".csv,.xlsx,.txt"
                    className="hidden"
                    onChange={handleImportFile}
                  />
                  <button
                    onClick={handleTogglePublish}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer ${
                      activeCalendar.status === 'published'
                        ? 'bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-950/60 dark:text-amber-300'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {activeCalendar.status === 'published' ? 'Jadikan Draf' : 'Terbitkan Kalender'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteCalendar(activeCalendar)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Hapus Kalender
                  </button>
                </>
              )}
              <button
                onClick={() => exportCalendarExcel(activeCalendar)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Excel
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500">
            {isAdmin
              ? 'Belum ada kalender pendidikan resmi. Klik "Kalender Baru" untuk membuatnya sesuai SK Dinas/Sekolah.'
              : 'Admin Sekolah belum menerbitkan kalender pendidikan resmi. Anda tetap dapat mencatat agenda pribadi.'}
          </div>
        )}
      </div>

      {/* Pre-approval warning / official seal banner */}
      {activeCalendar && activeCalendar.status !== 'published' && isAdmin && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
          <span className="font-semibold">
            Kalender Pendidikan belum disahkan oleh Admin. Data ini masih berupa hasil analisis dan belum dapat digunakan sebagai acuan resmi sekolah.
          </span>
        </div>
      )}

      {activeCalendar && activeCalendar.status === 'published' && activeCalendar.approvedByName && (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/80 dark:bg-emerald-950/30 px-4 py-2.5 flex items-center gap-2 text-xs text-emerald-900 dark:text-emerald-200">
          <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>
            Disahkan oleh <strong>{activeCalendar.approvedByName}</strong>
            {activeCalendar.approvedAt ? ` pada ${formatDateIndo(activeCalendar.approvedAt.slice(0, 10))}` : ''}
            {activeCalendar.sourceFileName ? ` · Sumber: ${activeCalendar.sourceFileName}` : ''}
          </span>
        </div>
      )}

      {/* Admin AI Calendar Analysis History */}
      {isAdmin && sortedAnalyses.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
              Riwayat Analisis Dokumen Kalender ({sortedAnalyses.length})
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {sortedAnalyses.slice(0, 6).map((item) => {
              const sMeta = ANALYSIS_STATUS_META[item.analysisStatus];
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-3 flex flex-col justify-between gap-2 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                        {item.fileName}
                      </span>
                      <span className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full ${sMeta.badgeClass}`}>
                        {sMeta.label}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      TA {item.academicYear} · {item.semesterScope} · {item.extractedEvents.length} agenda ·{' '}
                      {item.storageMode === 'firebase_storage' ? 'Cloud Storage' : 'IndexedDB'}
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingAnalysis(item);
                        setAnalyzerOpen(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Buka / Tinjau
                    </button>
                    {item.analysisStatus !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => void onDeleteAnalysis(item.id, item.storagePath, item.localFileId)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Hapus analisis"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filters & Sub-view switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(['list', 'monthly', 'analysis', 'history'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setViewMode(tab)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                viewMode === tab
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {tab === 'list'
                ? 'Daftar Agenda'
                : tab === 'monthly'
                  ? 'Per Bulan'
                  : tab === 'analysis'
                    ? 'Analisis & JP Efektif'
                    : `Riwayat Versi (${calRevisions.length})`}
            </button>
          ))}
        </div>

        {viewMode !== 'history' && (
          <div className="flex flex-wrap items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | CalendarEventCategory)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            >
              <option value="ALL">Semua Kategori</option>
              {(Object.keys(CALENDAR_CATEGORY_META) as CalendarEventCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CALENDAR_CATEGORY_META[cat].label}
                </option>
              ))}
            </select>
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
            />
          </div>
        )}
      </div>

      {/* Content */}
      {viewMode === 'analysis' ? (
        <CalendarAnalysisDashboard
          user={user}
          calendar={activeCalendar}
          analysis={
            isAdmin
              ? sortedAnalyses.find((a) => a.linkedCalendarId === activeCalendar?.id) ||
                sortedAnalyses[0] ||
                null
              : null
          }
          allCalendars={sortedCalendars}
          calcConfig={activeCalendar?.calcConfig || previewCalcConfig}
          onChangeConfig={isAdmin ? setPreviewCalcConfig : undefined}
          onViewSource={
            isAdmin && sortedAnalyses.length > 0
              ? () => {
                  const target =
                    sortedAnalyses.find((a) => a.linkedCalendarId === activeCalendar?.id) ||
                    sortedAnalyses[0];
                  setEditingAnalysis(target);
                  setAnalyzerOpen(true);
                }
              : undefined
          }
        />
      ) : viewMode === 'history' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
          {calRevisions.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              <History className="w-6 h-6 mx-auto mb-2 text-slate-400" />
              Belum ada catatan perubahan versi kalender.
            </div>
          ) : (
            calRevisions.map((r) => (
              <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">v{r.version}</span>
                  <span className="mx-2 text-slate-300">·</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-100">{r.summary}</span>
                </div>
                <div className="text-slate-500 whitespace-nowrap">
                  {r.changedByName} · {formatDateIndo(r.createdAt)}
                </div>
              </div>
            ))
          )}
        </div>
      ) : viewMode === 'monthly' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {eventsByMonth.length === 0 ? (
            <div className="md:col-span-2 xl:col-span-3 bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center text-xs text-slate-500">
              Tidak ada agenda pada filter saat ini.
            </div>
          ) : (
            eventsByMonth.map(([mk, list]) => (
              <div
                key={mk}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3"
              >
                <div className="font-display text-sm font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
                  {formatMonthKeyIndo(mk)}
                </div>
                <div className="space-y-2">
                  {list.map((ev) => (
                    <div key={ev.id} className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-slate-500">
                          {ev.startDate.slice(8, 10)}
                          {ev.endDate !== ev.startDate ? `–${ev.endDate.slice(8, 10)}` : ''}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${CALENDAR_CATEGORY_META[ev.category].chipClass}`}
                        >
                          {ev.source === 'personal' ? 'Pribadi' : CALENDAR_CATEGORY_META[ev.category].label}
                        </span>
                      </div>
                      <div className="font-semibold text-slate-800 dark:text-slate-100">{ev.title}</div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-3 px-4 text-left">Tanggal</th>
                  <th className="py-3 px-4 text-left">Agenda / Kegiatan</th>
                  <th className="py-3 px-4 text-left">Kategori</th>
                  <th className="py-3 px-4 text-center">Minggu Efektif</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {mergedEvents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      Belum ada agenda kalender pada filter ini.
                    </td>
                  </tr>
                ) : (
                  mergedEvents.map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {formatDateIndo(ev.startDate)}
                        {ev.endDate !== ev.startDate && (
                          <div className="text-[10px] text-slate-400">s.d. {formatDateIndo(ev.endDate)}</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                          {ev.source === 'official' && !isAdmin && (
                            <Lock className="w-3 h-3 text-slate-400 shrink-0" aria-label="Resmi sekolah" />
                          )}
                          <span>{ev.title}</span>
                        </div>
                        {ev.description && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{ev.description}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${CALENDAR_CATEGORY_META[ev.category].chipClass}`}
                        >
                          {ev.source === 'personal' ? 'Pribadi' : CALENDAR_CATEGORY_META[ev.category].label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center text-xs">
                        {ev.source === 'official' && ev.affectsEffectiveWeek ? (
                          <span className="font-semibold text-rose-600 dark:text-rose-400">Tidak Efektif</span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {ev.source === 'official' && isAdmin && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => openEditOfficialEvent(ev)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteOfficialEvent(ev)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        {ev.source === 'personal' && isAdmin && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => {
                                setEditingPersonal(ev.raw);
                                setPTitle(ev.raw.title);
                                setPCat(ev.raw.category);
                                setPStart(ev.raw.startDate);
                                setPEnd(ev.raw.endDate);
                                setPDesc(ev.raw.description || '');
                                setPersonalModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onDeletePersonalEvent(ev.id)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <CalendarAnalyzerModal
        open={analyzerOpen}
        onClose={() => {
          setAnalyzerOpen(false);
          setEditingAnalysis(null);
        }}
        user={user}
        mode={mode}
        initialAnalysis={editingAnalysis}
        existingCalendars={sortedCalendars}
        onSaveAnalysis={onSaveAnalysis}
        onApproveAnalysis={onApproveAnalysis}
        notify={notify}
      />

      {/* Calendar Period Modal */}
      {calModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={handleSaveCalMeta}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">
                {editingCalMeta ? 'Pengaturan Periode Kalender Resmi' : 'Buat Kalender Pendidikan Resmi'}
              </h3>
              <button type="button" onClick={() => setCalModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Tahun Ajaran</label>
                <input value={calAcademicYear} onChange={(e) => setCalAcademicYear(e.target.value)} placeholder="2026/2027" className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" required />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Semester</label>
                <select value={calSemester} onChange={(e) => setCalSemester(e.target.value as Semester)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tanggal Awal</label>
                <input type="date" value={calStart} onChange={(e) => setCalStart(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono" required />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tanggal Akhir</label>
                <input type="date" value={calEnd} onChange={(e) => setCalEnd(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono" required />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Hari Belajar Sekolah</label>
              <div className="flex flex-wrap gap-2">
                {INDO_DAYS.map((day) => {
                  const active = calSchoolDays.includes(day.id);
                  return (
                    <button
                      key={day.id}
                      type="button"
                      onClick={() =>
                        setCalSchoolDays((prev) =>
                          prev.includes(day.id) ? prev.filter((x) => x !== day.id) : [...prev, day.id],
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                        active
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Catatan Perubahan (Versi)</label>
              <input value={calChangeSummary} onChange={(e) => setCalChangeSummary(e.target.value)} placeholder="Contoh: Penyesuaian awal semester sesuai SK Dinas" className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCalModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer">Batal</button>
              <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer">
                <Save className="w-3.5 h-3.5" /> Simpan Kalender
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Official Event Modal (Admin) */}
      {evModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={handleSubmitOfficialEvent}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">
                {editingOfficialEv ? 'Edit Agenda Resmi Sekolah' : 'Tambah Agenda Resmi Sekolah'}
              </h3>
              <button type="button" onClick={() => setEvModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Judul Agenda</label>
              <input value={evTitle} onChange={(e) => setEvTitle(e.target.value)} placeholder="Contoh: Pekan Asesmen Tengah Semester" className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" required />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Kategori</label>
                <select value={evCat} onChange={(e) => setEvCat(e.target.value as CalendarEventCategory)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                  <option value="libur">Hari Libur</option>
                  <option value="kegiatan_sekolah">Kegiatan Sekolah</option>
                  <option value="asesmen">Asesmen</option>
                  <option value="ujian">Ujian / SAS</option>
                  <option value="kegiatan_khusus">Kegiatan Khusus</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Mulai</label>
                <input type="date" value={evStart} onChange={(e) => setEvStart(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono" required />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Selesai</label>
                <input type="date" value={evEnd} onChange={(e) => setEvEnd(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono" required />
              </div>
            </div>
            <label className="flex items-start gap-2.5 text-xs bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 cursor-pointer">
              <input type="checkbox" checked={evAffects} onChange={(e) => setEvAffects(e.target.checked)} className="mt-0.5 rounded" />
              <span>
                <strong>Menghitung sebagai hari tidak efektif.</strong> (Catatan: satu hari libur tidak otomatis membuat satu minggu penuh menjadi tidak efektif.)
              </span>
            </label>
            <div>
              <label className="block text-xs font-semibold mb-1">Keterangan (Opsional)</label>
              <textarea rows={2} value={evDesc} onChange={(e) => setEvDesc(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEvModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer">Batal</button>
              <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer">
                <Save className="w-3.5 h-3.5" /> Simpan Agenda Resmi
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Personal Event Modal */}
      {isAdmin && personalModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={handleSubmitPersonal}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">
                {editingPersonal ? 'Edit Agenda Pribadi' : 'Tambah Agenda Pribadi Guru'}
              </h3>
              <button type="button" onClick={() => setPersonalModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Agenda pribadi hanya terlihat di akun Anda dan tidak mengubah kalender resmi sekolah.
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">Judul Agenda</label>
              <input value={pTitle} onChange={(e) => setPTitle(e.target.value)} placeholder="Contoh: Pengingat remedial kelas VIII-A" className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" required />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Kategori</label>
                <select value={pCat} onChange={(e) => setPCat(e.target.value as CalendarEventCategory)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                  <option value="pribadi">Agenda Pribadi</option>
                  <option value="asesmen">Pengingat Asesmen</option>
                  <option value="kegiatan_khusus">Kegiatan Khusus</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Mulai</label>
                <input type="date" value={pStart} onChange={(e) => setPStart(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono" required />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Selesai</label>
                <input type="date" value={pEnd} onChange={(e) => setPEnd(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono" required />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Catatan</label>
              <textarea rows={2} value={pDesc} onChange={(e) => setPDesc(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPersonalModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer">Batal</button>
              <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer">
                <Save className="w-3.5 h-3.5" /> Simpan Agenda Pribadi
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
