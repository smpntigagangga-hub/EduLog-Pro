import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Clock,
  Plus,
  Pencil,
  Trash2,
  Download,
  Upload,
  Printer,
  AlertTriangle,
  CalendarRange,
  List,
  Save,
  X,
  Lock,
} from 'lucide-react';
import {
  createSafeId,
  type AdminDocStatus,
  type ScheduleSlot,
  type SchoolCalendar,
  type Semester,
  type TeachingSchedule,
  type UserProfile,
} from '../../types/edulog';
import {
  ADMIN_STATUS_META,
  detectScheduleConflicts,
  INDO_DAYS,
  resolveSchoolId,
} from '../../utils/adminCalc';
import {
  escapeHtml,
  exportScheduleExcel,
  parseScheduleImportFile,
  printDocumentWithLetterhead,
} from '../../utils/adminExport';

interface JadwalPelajaranViewProps {
  user: UserProfile;
  schedules: TeachingSchedule[];
  activeCalendar: SchoolCalendar | null;
  defaultSubject: string;
  onSaveSchedule: (schedule: TeachingSchedule, summary: string) => Promise<void>;
  onDeleteSchedule: (id: string) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

const WEEKDAYS = INDO_DAYS.filter((d) => d.id <= 6); // Senin–Sabtu

export function JadwalPelajaranView({
  user,
  schedules,
  activeCalendar,
  defaultSubject,
  onSaveSchedule,
  onDeleteSchedule,
  notify,
}: JadwalPelajaranViewProps) {
  const isAdmin = user.role === 'admin';
  const schoolId = resolveSchoolId(user);
  const fileRef = useRef<HTMLInputElement>(null);

  const sortedSchedules = useMemo(
    () =>
      [...schedules].sort((a, b) => {
        if (a.isOfficial !== b.isOfficial) return a.isOfficial ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      }),
    [schedules],
  );

  const [selectedId, setSelectedId] = useState<string>(sortedSchedules[0]?.id || '');
  const activeSchedule =
    sortedSchedules.find((s) => s.id === selectedId) || sortedSchedules[0] || null;
  const canEditActive =
    activeSchedule !== null && (!activeSchedule.isOfficial || isAdmin);

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // Schedule metadata modal
  const [schedModalOpen, setSchedModalOpen] = useState(false);
  const [editingMeta, setEditingMeta] = useState(false);
  const [sTitle, setSTitle] = useState('');
  const [sYear, setSYear] = useState(activeCalendar?.academicYear || '2026/2027');
  const [sSemester, setSSemester] = useState<Semester>(activeCalendar?.semester || 'Ganjil');
  const [sOfficial, setSOfficial] = useState(false);
  const [sBreaks, setSBreaks] = useState('09:30–09:45, 12:00–12:30');
  const [sStatus, setSStatus] = useState<AdminDocStatus>('draft');

  // Slot modal
  const [slotModalOpen, setSlotModalOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<ScheduleSlot | null>(null);
  const [slotDay, setSlotDay] = useState(1);
  const [slotPeriod, setSlotPeriod] = useState('Jam 1–2');
  const [slotStart, setSlotStart] = useState('07:30');
  const [slotEnd, setSlotEnd] = useState('08:50');
  const [slotSubject, setSlotSubject] = useState(defaultSubject || user.subject || 'Matematika');
  const [slotClass, setSlotClass] = useState('');
  const [slotTeacher, setSlotTeacher] = useState(user.fullName);
  const [slotRoom, setSlotRoom] = useState('');
  const [slotJp, setSlotJp] = useState(2);

  const conflicts = useMemo(
    () => (activeSchedule ? detectScheduleConflicts(activeSchedule.slots) : []),
    [activeSchedule],
  );

  const totalJp = useMemo(
    () => (activeSchedule ? activeSchedule.slots.reduce((s, sl) => s + (sl.jp || 0), 0) : 0),
    [activeSchedule],
  );

  const sortedSlots = useMemo(() => {
    if (!activeSchedule) return [];
    return [...activeSchedule.slots].sort((a, b) =>
      a.dayOfWeek !== b.dayOfWeek
        ? a.dayOfWeek - b.dayOfWeek
        : a.startTime.localeCompare(b.startTime),
    );
  }, [activeSchedule]);

  const slotsByDay = useMemo(() => {
    const map = new Map<number, ScheduleSlot[]>();
    WEEKDAYS.forEach((d) => map.set(d.id, []));
    sortedSlots.forEach((s) => {
      const list = map.get(s.dayOfWeek) || [];
      list.push(s);
      map.set(s.dayOfWeek, list);
    });
    return map;
  }, [sortedSlots]);

  const conflictSlotIds = useMemo(() => {
    const set = new Set<string>();
    conflicts.forEach((c) => {
      set.add(c.slotAId);
      set.add(c.slotBId);
    });
    return set;
  }, [conflicts]);

  const openNewSchedule = (official: boolean) => {
    setEditingMeta(false);
    setSTitle(official ? 'Jadwal Resmi Sekolah' : `Jadwal Mengajar — ${user.fullName}`);
    setSYear(activeCalendar?.academicYear || '2026/2027');
    setSSemester(activeCalendar?.semester || 'Ganjil');
    setSOfficial(official && isAdmin);
    setSBreaks('09:30–09:45, 12:00–12:30');
    setSStatus('draft');
    setSchedModalOpen(true);
  };

  const openEditMeta = () => {
    if (!activeSchedule) return;
    setEditingMeta(true);
    setSTitle(activeSchedule.title);
    setSYear(activeSchedule.academicYear);
    setSSemester(activeSchedule.semester);
    setSOfficial(activeSchedule.isOfficial);
    setSBreaks(activeSchedule.breakTimes || '');
    setSStatus(activeSchedule.status);
    setSchedModalOpen(true);
  };

  const handleSubmitScheduleMeta = async (e: FormEvent) => {
    e.preventDefault();
    if (!sTitle.trim()) {
      notify('warning', 'Judul jadwal wajib diisi.');
      return;
    }
    const now = new Date().toISOString();
    if (editingMeta && activeSchedule) {
      const updated: TeachingSchedule = {
        ...activeSchedule,
        title: sTitle.trim(),
        academicYear: sYear.trim() || '2026/2027',
        semester: sSemester,
        breakTimes: sBreaks.trim(),
        status: sStatus,
        updatedAt: now,
      };
      await onSaveSchedule(updated, `Memperbarui informasi jadwal "${updated.title}".`);
    } else {
      const created: TeachingSchedule = {
        id: createSafeId('sch'),
        ownerId: user.uid,
        schoolId,
        isOfficial: sOfficial && isAdmin,
        academicYear: sYear.trim() || '2026/2027',
        semester: sSemester,
        title: sTitle.trim(),
        breakTimes: sBreaks.trim(),
        slots: [],
        status: sStatus,
        createdAt: now,
        updatedAt: now,
      };
      await onSaveSchedule(created, `Membuat jadwal baru "${created.title}".`);
      setSelectedId(created.id);
    }
    setSchedModalOpen(false);
  };

  const openAddSlot = (dayId = 1) => {
    setEditingSlot(null);
    setSlotDay(dayId);
    setSlotPeriod('Jam 1–2');
    setSlotStart('07:30');
    setSlotEnd('08:50');
    setSlotSubject(defaultSubject || user.subject || 'Matematika');
    setSlotClass('');
    setSlotTeacher(user.fullName);
    setSlotRoom('');
    setSlotJp(2);
    setSlotModalOpen(true);
  };

  const openEditSlot = (slot: ScheduleSlot) => {
    setEditingSlot(slot);
    setSlotDay(slot.dayOfWeek);
    setSlotPeriod(slot.periodLabel);
    setSlotStart(slot.startTime);
    setSlotEnd(slot.endTime);
    setSlotSubject(slot.subject);
    setSlotClass(slot.className);
    setSlotTeacher(slot.teacherName || '');
    setSlotRoom(slot.room || '');
    setSlotJp(slot.jp);
    setSlotModalOpen(true);
  };

  const handleSubmitSlot = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeSchedule) return;
    if (!slotSubject.trim() || !slotClass.trim()) {
      notify('warning', 'Mata pelajaran dan kelas wajib diisi.');
      return;
    }
    if (slotEnd <= slotStart) {
      notify('warning', 'Jam selesai harus lebih akhir dari jam mulai.');
      return;
    }
    const nextSlot: ScheduleSlot = {
      id: editingSlot?.id || createSafeId('sl'),
      dayOfWeek: slotDay,
      periodLabel: slotPeriod.trim() || 'Jam 1',
      startTime: slotStart,
      endTime: slotEnd,
      subject: slotSubject.trim(),
      className: slotClass.trim(),
      teacherName: slotTeacher.trim(),
      room: slotRoom.trim(),
      jp: Math.max(1, Math.min(12, Math.round(slotJp || 1))),
    };
    const nextSlots = editingSlot
      ? activeSchedule.slots.map((s) => (s.id === editingSlot.id ? nextSlot : s))
      : [...activeSchedule.slots, nextSlot];
    const updated: TeachingSchedule = {
      ...activeSchedule,
      slots: nextSlots,
      updatedAt: new Date().toISOString(),
    };
    await onSaveSchedule(
      updated,
      editingSlot
        ? `Mengubah slot ${nextSlot.subject} (${nextSlot.className}).`
        : `Menambahkan slot ${nextSlot.subject} (${nextSlot.className}).`,
    );
    setSlotModalOpen(false);
  };

  const handleDeleteSlot = async (slotId: string) => {
    if (!activeSchedule) return;
    const updated: TeachingSchedule = {
      ...activeSchedule,
      slots: activeSchedule.slots.filter((s) => s.id !== slotId),
      updatedAt: new Date().toISOString(),
    };
    await onSaveSchedule(updated, 'Menghapus slot jam pelajaran.');
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeSchedule) return;
    try {
      const imported = await parseScheduleImportFile(file);
      if (imported.length === 0) {
        notify('warning', 'Tidak ada baris jadwal yang valid pada file tersebut.');
        return;
      }
      const updated: TeachingSchedule = {
        ...activeSchedule,
        slots: [...activeSchedule.slots, ...imported],
        updatedAt: new Date().toISOString(),
      };
      await onSaveSchedule(updated, `Mengimpor ${imported.length} slot dari file ${file.name}.`);
      notify('success', `${imported.length} slot jadwal berhasil diimpor.`);
    } catch (err) {
      console.error(err);
      notify('error', 'Gagal membaca file Excel/CSV. Pastikan format kolom sesuai template.');
    }
  };

  const handlePrint = () => {
    if (!activeSchedule) return;
    const rowsHtml = sortedSlots
      .map((sl) => {
        const dayLabel = INDO_DAYS.find((d) => d.id === sl.dayOfWeek)?.label || sl.dayOfWeek;
        return `<tr>
          <td class="text-center">${escapeHtml(dayLabel)}</td>
          <td class="text-center">${escapeHtml(sl.periodLabel)}</td>
          <td class="text-center">${escapeHtml(sl.startTime)}–${escapeHtml(sl.endTime)}</td>
          <td>${escapeHtml(sl.subject)}</td>
          <td class="text-center">${escapeHtml(sl.className)}</td>
          <td>${escapeHtml(sl.teacherName || '-')}</td>
          <td class="text-center">${escapeHtml(sl.room || '-')} (${sl.jp} JP)</td>
        </tr>`;
      })
      .join('');
    printDocumentWithLetterhead({
      user,
      title: activeSchedule.title,
      subtitle: `TA ${activeSchedule.academicYear} · Semester ${activeSchedule.semester} · Total ${totalJp} JP/minggu${activeSchedule.breakTimes ? ` · Istirahat: ${activeSchedule.breakTimes}` : ''}`,
      orientation: 'landscape',
      bodyHtml: `<table>
        <thead>
          <tr>
            <th>Hari</th>
            <th>Jam Ke-</th>
            <th>Waktu</th>
            <th>Mata Pelajaran</th>
            <th>Kelas</th>
            <th>Guru</th>
            <th>Ruang / JP</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || '<tr><td colspan="7" class="text-center">Belum ada jadwal.</td></tr>'}</tbody>
      </table>`,
    });
  };

  return (
    <div className="space-y-5">
      {/* Header & schedule switcher */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Jadwal Pelajaran
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola jadwal mengajar mingguan (resmi sekolah atau pribadi) lengkap dengan deteksi bentrok otomatis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openNewSchedule(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Jadwal Pribadi
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => openNewSchedule(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Jadwal Resmi Sekolah
            </button>
          )}
        </div>
      </div>

      {/* Tabs of schedules */}
      {sortedSchedules.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {sortedSchedules.map((sch) => {
            const active = activeSchedule?.id === sch.id;
            return (
              <button
                key={sch.id}
                type="button"
                onClick={() => setSelectedId(sch.id)}
                className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                  active
                    ? 'bg-indigo-50 border-indigo-300 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300'
                }`}
              >
                {sch.isOfficial && <Lock className="w-3.5 h-3.5 text-teal-600" />}
                <span className="truncate max-w-[200px]">{sch.title}</span>
                <span className="text-[10px] opacity-75">
                  ({sch.slots.length} slot)
                </span>
              </button>
            );
          })}
        </div>
      )}

      {!activeSchedule ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center space-y-3">
          <Clock className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Belum ada jadwal pelajaran
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Buat jadwal mengajar pribadi Anda{isAdmin ? ' atau terbitkan jadwal resmi sekolah untuk seluruh guru' : ''}.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Active schedule toolbar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {activeSchedule.title}
                </h3>
                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${ADMIN_STATUS_META[activeSchedule.status].badgeClass}`}
                >
                  {ADMIN_STATUS_META[activeSchedule.status].label}
                </span>
                {activeSchedule.isOfficial && (
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
                    Resmi Sekolah
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                TA {activeSchedule.academicYear} · Semester {activeSchedule.semester} · Total{' '}
                <strong className="text-slate-700 dark:text-slate-200">{totalJp} JP/minggu</strong>
                {activeSchedule.breakTimes ? ` · Istirahat: ${activeSchedule.breakTimes}` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  <CalendarRange className="w-3.5 h-3.5" />
                  Grid
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                    viewMode === 'list'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  Daftar
                </button>
              </div>

              {canEditActive && (
                <>
                  <button
                    type="button"
                    onClick={() => openAddSlot(1)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Jam
                  </button>
                  <button
                    type="button"
                    onClick={openEditMeta}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit Info
                  </button>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Impor Excel/CSV
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".xlsx,.csv,.txt"
                    className="hidden"
                    onChange={handleImportFile}
                  />
                </>
              )}

              <button
                type="button"
                onClick={() => exportScheduleExcel(activeSchedule, user.schoolName)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak / PDF
              </button>

              {canEditActive && (
                <button
                  type="button"
                  onClick={() => onDeleteSchedule(activeSchedule.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus
                </button>
              )}
            </div>
          </div>

          {!canEditActive && (
            <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50 dark:bg-sky-950/30 px-4 py-2.5 text-xs text-sky-800 dark:text-sky-300 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                Jadwal resmi sekolah bersifat baca-saja untuk guru. Untuk mencatat jadwal mengajar pribadi, buat tab <strong>Jadwal Pribadi</strong>.
              </span>
            </div>
          )}

          {/* Conflict warnings */}
          {conflicts.length > 0 && (
            <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-rose-700 dark:text-rose-300">
                <AlertTriangle className="w-4 h-4" />
                Terdeteksi {conflicts.length} potensi bentrok jadwal
              </div>
              <ul className="list-disc pl-5 text-xs text-rose-700 dark:text-rose-300 space-y-0.5">
                {conflicts.slice(0, 6).map((c) => (
                  <li key={c.id}>{c.message}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Weekly Grid view */}
          {viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {WEEKDAYS.map((day) => {
                const daySlots = slotsByDay.get(day.id) || [];
                return (
                  <div
                    key={day.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col"
                  >
                    <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/40">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                          {day.label}
                        </h4>
                        <span className="text-[11px] text-slate-500">
                          {daySlots.reduce((s, x) => s + x.jp, 0)} JP · {daySlots.length} sesi
                        </span>
                      </div>
                      {canEditActive && (
                        <button
                          type="button"
                          onClick={() => openAddSlot(day.id)}
                          className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 cursor-pointer"
                          title={`Tambah sesi hari ${day.label}`}
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <div className="p-3 space-y-2.5 flex-1">
                      {daySlots.length === 0 ? (
                        <p className="text-xs text-slate-400 italic py-4 text-center">
                          Belum ada sesi
                        </p>
                      ) : (
                        daySlots.map((slot) => {
                          const hasConflict = conflictSlotIds.has(slot.id);
                          return (
                            <div
                              key={slot.id}
                              className={`rounded-xl border p-3 text-xs space-y-1 transition-colors ${
                                hasConflict
                                  ? 'border-rose-300 bg-rose-50/60 dark:border-rose-800 dark:bg-rose-950/30'
                                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                                  {slot.periodLabel} · {slot.startTime}–{slot.endTime}
                                </span>
                                {canEditActive && (
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => openEditSlot(slot)}
                                      className="p-1 rounded text-slate-500 hover:text-indigo-600 cursor-pointer"
                                      aria-label="Edit slot"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteSlot(slot.id)}
                                      className="p-1 rounded text-slate-500 hover:text-rose-600 cursor-pointer"
                                      aria-label="Hapus slot"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                              <div className="font-bold text-slate-900 dark:text-white text-sm">
                                {slot.subject}{' '}
                                <span className="font-semibold text-slate-500 dark:text-slate-400">
                                  · {slot.className}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-2">
                                {slot.teacherName && <span>{slot.teacherName}</span>}
                                {slot.room && <span>Ruang {slot.room}</span>}
                                <span>{slot.jp} JP</span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="px-4 py-3 text-left font-semibold">Hari</th>
                      <th className="px-4 py-3 text-left font-semibold">Jam Ke-</th>
                      <th className="px-4 py-3 text-left font-semibold">Waktu</th>
                      <th className="px-4 py-3 text-left font-semibold">Mapel</th>
                      <th className="px-4 py-3 text-center font-semibold">Kelas</th>
                      <th className="px-4 py-3 text-left font-semibold">Guru / Ruang</th>
                      <th className="px-4 py-3 text-center font-semibold">JP</th>
                      {canEditActive && <th className="px-4 py-3 text-right font-semibold">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {sortedSlots.length === 0 ? (
                      <tr>
                        <td
                          colSpan={canEditActive ? 8 : 7}
                          className="px-4 py-8 text-center text-slate-400"
                        >
                          Belum ada jam pelajaran pada jadwal ini.
                        </td>
                      </tr>
                    ) : (
                      sortedSlots.map((slot) => {
                        const dayLabel =
                          INDO_DAYS.find((d) => d.id === slot.dayOfWeek)?.label || slot.dayOfWeek;
                        const hasConflict = conflictSlotIds.has(slot.id);
                        return (
                          <tr
                            key={slot.id}
                            className={
                              hasConflict ? 'bg-rose-50/50 dark:bg-rose-950/20' : undefined
                            }
                          >
                            <td className="px-4 py-3 font-semibold">{dayLabel}</td>
                            <td className="px-4 py-3">{slot.periodLabel}</td>
                            <td className="px-4 py-3 tabular-nums">
                              {slot.startTime}–{slot.endTime}
                            </td>
                            <td className="px-4 py-3 font-semibold">{slot.subject}</td>
                            <td className="px-4 py-3 text-center">{slot.className}</td>
                            <td className="px-4 py-3 text-slate-500">
                              {[slot.teacherName, slot.room ? `Ruang ${slot.room}` : '']
                                .filter(Boolean)
                                .join(' · ') || '-'}
                            </td>
                            <td className="px-4 py-3 text-center font-semibold">{slot.jp}</td>
                            {canEditActive && (
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => openEditSlot(slot)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSlot(slot.id)}
                                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Format impor Excel/CSV: kolom berurutan <code>Hari</code>, <code>Jam Ke-</code>,{' '}
            <code>Waktu (07:30-08:50)</code>, <code>Mapel</code>, <code>Kelas</code>,{' '}
            <code>Guru</code>, <code>Ruang</code>, <code>JP</code>.
          </p>
        </div>
      )}

      {/* Modal: Schedule metadata */}
      {schedModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={handleSubmitScheduleMeta}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display font-bold text-base">
                {editingMeta ? 'Edit Informasi Jadwal' : sOfficial ? 'Jadwal Resmi Sekolah' : 'Jadwal Pribadi Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setSchedModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">Judul Jadwal</label>
                <input
                  value={sTitle}
                  onChange={(e) => setSTitle(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Tahun Ajaran</label>
                  <input
                    value={sYear}
                    onChange={(e) => setSYear(e.target.value)}
                    placeholder="2026/2027"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Semester</label>
                  <select
                    value={sSemester}
                    onChange={(e) => setSSemester(e.target.value as Semester)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Jam Istirahat</label>
                <input
                  value={sBreaks}
                  onChange={(e) => setSBreaks(e.target.value)}
                  placeholder="09:30–09:45, 12:00–12:30"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Status Dokumen</label>
                <select
                  value={sStatus}
                  onChange={(e) => setSStatus(e.target.value as AdminDocStatus)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="draft">Draf</option>
                  <option value="review">Perlu diperiksa</option>
                  <option value="final">Final</option>
                  <option value="needs_update">Perlu diperbarui</option>
                </select>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSchedModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Slot CRUD */}
      {slotModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={handleSubmitSlot}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display font-bold text-base">
                {editingSlot ? 'Edit Slot Jadwal' : 'Tambah Slot Jadwal'}
              </h3>
              <button
                type="button"
                onClick={() => setSlotModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Hari</label>
                  <select
                    value={slotDay}
                    onChange={(e) => setSlotDay(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    {WEEKDAYS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Label Jam</label>
                  <input
                    value={slotPeriod}
                    onChange={(e) => setSlotPeriod(e.target.value)}
                    placeholder="Jam 1–2"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Mulai</label>
                  <input
                    type="time"
                    value={slotStart}
                    onChange={(e) => setSlotStart(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Selesai</label>
                  <input
                    type="time"
                    value={slotEnd}
                    onChange={(e) => setSlotEnd(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Jumlah JP</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={slotJp}
                    onChange={(e) => setSlotJp(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Mata Pelajaran</label>
                  <input
                    value={slotSubject}
                    onChange={(e) => setSlotSubject(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Kelas</label>
                  <input
                    value={slotClass}
                    onChange={(e) => setSlotClass(e.target.value)}
                    placeholder="VIII-A"
                    required
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Nama Guru</label>
                  <input
                    value={slotTeacher}
                    onChange={(e) => setSlotTeacher(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Ruang</label>
                  <input
                    value={slotRoom}
                    onChange={(e) => setSlotRoom(e.target.value)}
                    placeholder="Lab / R.08"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSlotModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Simpan Slot
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
