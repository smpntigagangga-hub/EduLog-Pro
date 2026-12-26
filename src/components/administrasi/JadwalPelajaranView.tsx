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
  Sparkles,
  GraduationCap,
  Users,
  Send,
  EyeOff,
  Eye,
  Search,
  FileText,
  FileUp,
  LayoutGrid,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import {
  createSafeId,
  type AdminDocStatus,
  type OfficialScheduleFile,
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
  splitScheduleTeachers,
} from '../../utils/adminCalc';
import {
  escapeHtml,
  exportScheduleExcel,
  parseScheduleImportFile,
  printDocumentWithLetterhead,
} from '../../utils/adminExport';
import {
  formatFileSize,
  validateCalendarFile,
} from '../../utils/calendarFileDb';
import { loadOfficialScheduleFileBlob } from '../../services/dataAdapter';
import { PdfCanvasViewer } from '../common/PdfCanvasViewer';
import { ScheduleAnalyzerModal } from './ScheduleAnalyzerModal';

interface JadwalPelajaranViewProps {
  user: UserProfile;
  schedules: TeachingSchedule[];
  officialScheduleFiles?: OfficialScheduleFile[];
  activeCalendar: SchoolCalendar | null;
  defaultSubject: string;
  onSaveSchedule: (schedule: TeachingSchedule, summary: string) => Promise<void>;
  onDeleteSchedule: (id: string) => Promise<void>;
  onUploadOfficialFile?: (params: {
    file: File;
    title: string;
    academicYear: string;
    semester: Semester;
    isPublished: boolean;
  }) => Promise<void>;
  onToggleOfficialFilePublish?: (
    fileDoc: OfficialScheduleFile,
    isPublished: boolean,
  ) => Promise<void>;
  onDeleteOfficialFile?: (fileDoc: OfficialScheduleFile) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

const WEEKDAYS = INDO_DAYS.filter((d) => d.id <= 6); // Senin–Sabtu

type ViewMode = 'keseluruhan' | 'per_guru' | 'per_kelas';

export function JadwalPelajaranView({
  user,
  schedules,
  officialScheduleFiles = [],
  activeCalendar,
  defaultSubject,
  onSaveSchedule,
  onDeleteSchedule,
  onUploadOfficialFile,
  onToggleOfficialFilePublish,
  onDeleteOfficialFile,
  notify,
}: JadwalPelajaranViewProps) {
  const isAdmin = user.role === 'admin';
  const schoolId = resolveSchoolId(user);
  const fileRef = useRef<HTMLInputElement>(null);
  const officialFileInputRef = useRef<HTMLInputElement>(null);

  // Non-admins (Guru Mapel & BK) can only view published official schedules
  const sortedSchedules = useMemo(() => {
    const visible = isAdmin
      ? schedules
      : schedules.filter((s) => s.isOfficial && s.status === 'final');
    return [...visible].sort((a, b) => {
      if (a.isOfficial !== b.isOfficial) return a.isOfficial ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [schedules, isAdmin]);

  const [selectedId, setSelectedId] = useState<string>(sortedSchedules[0]?.id || '');
  const activeSchedule =
    sortedSchedules.find((s) => s.id === selectedId) || sortedSchedules[0] || null;
  const canEditActive = isAdmin && activeSchedule !== null;

  const [viewMode, setViewMode] = useState<ViewMode>('keseluruhan');
  const [overallDisplay, setOverallDisplay] = useState<'grid' | 'list'>('grid');
  const [selectedClass, setSelectedClass] = useState<string>('ALL');
  const [selectedTeacher, setSelectedTeacher] = useState<string>('ALL');
  const [teacherSearch, setTeacherSearch] = useState<string>('');
  const [aiModalOpen, setAiModalOpen] = useState(false);

  // Official schedule file upload & preview states
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [upFile, setUpFile] = useState<File | null>(null);
  const [upTitle, setUpTitle] = useState('');
  const [upYear, setUpYear] = useState(activeCalendar?.academicYear || '2026/2027');
  const [upSemester, setUpSemester] = useState<Semester>(activeCalendar?.semester || 'Ganjil');
  const [upPublish, setUpPublish] = useState(true);
  const [upSaving, setUpSaving] = useState(false);
  const [confirmDeleteFileId, setConfirmDeleteFileId] = useState<string | null>(null);
  const [loadingFileId, setLoadingFileId] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<{
    doc: OfficialScheduleFile;
    url: string;
    blob: Blob | null;
    isTempBlob: boolean;
  } | null>(null);

  const visibleOfficialFiles = useMemo(() => {
    const scoped = officialScheduleFiles.filter(
      (f) => (f.schoolId || schoolId) === schoolId,
    );
    const list = isAdmin ? scoped : scoped.filter((f) => f.isPublished);
    return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [officialScheduleFiles, isAdmin, schoolId]);

  const resolveOfficialFileUrl = async (
    fileDoc: OfficialScheduleFile,
  ): Promise<{ url: string; blob: Blob | null; isTempBlob: boolean } | null> => {
    if (fileDoc.downloadUrl) {
      return { url: fileDoc.downloadUrl, blob: null, isTempBlob: false };
    }
    const blob = await loadOfficialScheduleFileBlob(fileDoc);
    if (blob) {
      return { url: URL.createObjectURL(blob), blob, isTempBlob: true };
    }
    return null;
  };

  const handleOpenPreviewFile = async (fileDoc: OfficialScheduleFile) => {
    setLoadingFileId(fileDoc.id);
    try {
      const resolved = await resolveOfficialFileUrl(fileDoc);
      if (!resolved) {
        notify(
          'warning',
          'File ini belum tersedia di perangkat Anda. Minta Admin mengunggah ulang file jadwal resmi.',
        );
        return;
      }
      setPreviewFile({
        doc: fileDoc,
        url: resolved.url,
        blob: resolved.blob,
        isTempBlob: resolved.isTempBlob,
      });
    } catch {
      notify('error', 'Gagal membuka pratinjau file jadwal resmi.');
    } finally {
      setLoadingFileId(null);
    }
  };

  const closePreviewFile = () => {
    if (previewFile?.isTempBlob) {
      URL.revokeObjectURL(previewFile.url);
    }
    setPreviewFile(null);
  };

  const handleDownloadOfficialFile = async (fileDoc: OfficialScheduleFile) => {
    setLoadingFileId(fileDoc.id);
    try {
      const resolved = await resolveOfficialFileUrl(fileDoc);
      if (!resolved) {
        notify(
          'warning',
          'File ini belum dapat diunduh di perangkat ini. Minta Admin mengunggah ulang file jadwal resmi.',
        );
        return;
      }
      const a = document.createElement('a');
      a.href = resolved.url;
      a.download = fileDoc.fileName;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (resolved.isTempBlob) {
        window.setTimeout(() => URL.revokeObjectURL(resolved.url), 1500);
      }
    } catch {
      notify('error', 'Gagal mengunduh file jadwal resmi.');
    } finally {
      setLoadingFileId(null);
    }
  };

  const openOfficialUploadModal = () => {
    setUpFile(null);
    setUpTitle(`Jadwal Resmi Sekolah ${activeCalendar?.academicYear || '2026/2027'}`);
    setUpYear(activeCalendar?.academicYear || '2026/2027');
    setUpSemester(activeCalendar?.semester || 'Ganjil');
    setUpPublish(true);
    setUploadModalOpen(true);
  };

  const handlePickOfficialFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const check = validateCalendarFile(file);
    if (!check.ok) {
      notify('error', check.error || 'Format file jadwal resmi tidak didukung.');
      return;
    }
    setUpFile(file);
    if (!upTitle.trim()) {
      setUpTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
    }
  };

  const handleSubmitOfficialFile = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !onUploadOfficialFile) return;
    if (!upFile) {
      notify('warning', 'Pilih file jadwal resmi sekolah terlebih dahulu.');
      return;
    }
    if (!upTitle.trim()) {
      notify('warning', 'Judul dokumen jadwal resmi wajib diisi.');
      return;
    }
    setUpSaving(true);
    try {
      await onUploadOfficialFile({
        file: upFile,
        title: upTitle.trim(),
        academicYear: upYear.trim() || '2026/2027',
        semester: upSemester,
        isPublished: upPublish,
      });
      setUploadModalOpen(false);
    } finally {
      setUpSaving(false);
    }
  };

  // Schedule metadata modal (Admin only)
  const [schedModalOpen, setSchedModalOpen] = useState(false);
  const [editingMeta, setEditingMeta] = useState(false);
  const [sTitle, setSTitle] = useState('');
  const [sYear, setSYear] = useState(activeCalendar?.academicYear || '2026/2027');
  const [sSemester, setSSemester] = useState<Semester>(activeCalendar?.semester || 'Ganjil');
  const [sBreaks, setSBreaks] = useState('09:30–09:45, 12:00–12:30');
  const [sStatus, setSStatus] = useState<AdminDocStatus>('draft');

  // Slot modal (Admin only)
  const [slotModalOpen, setSlotModalOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<ScheduleSlot | null>(null);
  const [slotDay, setSlotDay] = useState(1);
  const [slotPeriod, setSlotPeriod] = useState('Jam 1–2');
  const [slotStart, setSlotStart] = useState('07:30');
  const [slotEnd, setSlotEnd] = useState('08:50');
  const [slotSubject, setSlotSubject] = useState(defaultSubject || user.subject || 'Matematika');
  const [slotClass, setSlotClass] = useState('');
  const [slotTeacher, setSlotTeacher] = useState('');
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

  const classList = useMemo(
    () =>
      Array.from(
        new Set(sortedSlots.map((s) => s.className.trim()).filter(Boolean)),
      ).sort((a, b) => a.localeCompare(b, 'id', { numeric: true })),
    [sortedSlots],
  );

  const teacherList = useMemo(
    () =>
      Array.from(
        new Set(sortedSlots.flatMap((s) => splitScheduleTeachers(s.teacherName))),
      ).sort((a, b) => a.localeCompare(b, 'id')),
    [sortedSlots],
  );

  const filteredTeacherList = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return teacherList;
    return teacherList.filter((t) => t.toLowerCase().includes(q));
  }, [teacherList, teacherSearch]);

  const activeClassSelection =
    selectedClass !== 'ALL' && classList.includes(selectedClass) ? selectedClass : 'ALL';
  const activeTeacherSelection =
    selectedTeacher !== 'ALL' && teacherList.includes(selectedTeacher) ? selectedTeacher : 'ALL';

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

  const classGroups = useMemo(() => {
    const targets = activeClassSelection === 'ALL' ? classList : [activeClassSelection];
    return targets.map((cls) => {
      const list = sortedSlots.filter((s) => s.className.trim() === cls);
      const jp = list.reduce((sum, x) => sum + (x.jp || 0), 0);
      return { key: cls, slots: list, totalJp: jp };
    });
  }, [classList, activeClassSelection, sortedSlots]);

  const teacherGroups = useMemo(() => {
    const baseTeachers =
      activeTeacherSelection === 'ALL' ? filteredTeacherList : [activeTeacherSelection];
    const groups = baseTeachers.map((teacher) => {
      const list = sortedSlots.filter((s) => splitScheduleTeachers(s.teacherName).includes(teacher));
      const jp = list.reduce((sum, x) => sum + (x.jp || 0), 0);
      return { key: teacher, slots: list, totalJp: jp };
    });
    if (activeTeacherSelection === 'ALL' && !teacherSearch.trim()) {
      const unassigned = sortedSlots.filter((s) => !(s.teacherName || '').trim());
      if (unassigned.length > 0) {
        groups.push({
          key: 'Tanpa Nama Guru',
          slots: unassigned,
          totalJp: unassigned.reduce((sum, x) => sum + (x.jp || 0), 0),
        });
      }
    }
    return groups;
  }, [filteredTeacherList, activeTeacherSelection, sortedSlots, teacherSearch]);

  const conflictSlotIds = useMemo(() => {
    const set = new Set<string>();
    conflicts.forEach((c) => {
      set.add(c.slotAId);
      set.add(c.slotBId);
    });
    return set;
  }, [conflicts]);

  const getExportContext = () => {
    if (viewMode === 'per_kelas') {
      if (activeClassSelection !== 'ALL') {
        return {
          slots: sortedSlots.filter((s) => s.className.trim() === activeClassSelection),
          filterLabel: `Kelas ${activeClassSelection}`,
          fileSuffix: `kelas_${activeClassSelection}`,
          groupBy: undefined as 'class' | 'teacher' | undefined,
        };
      }
      return {
        slots: sortedSlots,
        filterLabel: 'Per Kelas',
        fileSuffix: 'per_kelas',
        groupBy: 'class' as 'class' | 'teacher' | undefined,
      };
    }
    if (viewMode === 'per_guru') {
      if (activeTeacherSelection !== 'ALL') {
        return {
          slots: sortedSlots.filter((s) => (s.teacherName || '').trim() === activeTeacherSelection),
          filterLabel: `Guru ${activeTeacherSelection}`,
          fileSuffix: `guru_${activeTeacherSelection}`,
          groupBy: undefined as 'class' | 'teacher' | undefined,
        };
      }
      return {
        slots: sortedSlots,
        filterLabel: 'Per Guru',
        fileSuffix: 'per_guru',
        groupBy: 'teacher' as 'class' | 'teacher' | undefined,
      };
    }
    return {
      slots: sortedSlots,
      filterLabel: undefined,
      fileSuffix: undefined,
      groupBy: undefined as 'class' | 'teacher' | undefined,
    };
  };

  const switchViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    // Helpful default for non-admin guru switching to Per Guru
    if (mode === 'per_guru' && !isAdmin && selectedTeacher === 'ALL') {
      const normalizedMe = user.fullName.trim().toLowerCase();
      const matched = teacherList.find((t) => t.toLowerCase() === normalizedMe)
        || teacherList.find((t) => normalizedMe.length >= 4 && t.toLowerCase().includes(normalizedMe));
      if (matched) setSelectedTeacher(matched);
    }
  };

  const openNewSchedule = () => {
    if (!isAdmin) return;
    setEditingMeta(false);
    setSTitle(`Jadwal Resmi Sekolah ${activeCalendar?.academicYear || '2026/2027'}`);
    setSYear(activeCalendar?.academicYear || '2026/2027');
    setSSemester(activeCalendar?.semester || 'Ganjil');
    setSBreaks('09:30–09:45, 12:00–12:30');
    setSStatus('draft');
    setSchedModalOpen(true);
  };

  const openEditMeta = () => {
    if (!isAdmin || !activeSchedule) return;
    setEditingMeta(true);
    setSTitle(activeSchedule.title);
    setSYear(activeSchedule.academicYear);
    setSSemester(activeSchedule.semester);
    setSBreaks(activeSchedule.breakTimes || '');
    setSStatus(activeSchedule.status);
    setSchedModalOpen(true);
  };

  const handleTogglePublish = async () => {
    if (!isAdmin || !activeSchedule) return;
    const publishing = activeSchedule.status !== 'final';
    const now = new Date().toISOString();
    const updated: TeachingSchedule = {
      ...activeSchedule,
      isOfficial: true,
      status: publishing ? 'final' : 'draft',
      ...(publishing
        ? {
            publishedAt: now,
            publishedByName: user.fullName || user.email || 'Admin',
          }
        : {}),
      updatedAt: now,
    };
    await onSaveSchedule(
      updated,
      publishing
        ? `Menerbitkan jadwal resmi "${updated.title}" untuk seluruh Guru & BK.`
        : `Menarik jadwal "${updated.title}" kembali ke draf.`,
    );
  };

  const handleSaveFromAi = async (schedule: TeachingSchedule, publish: boolean) => {
    await onSaveSchedule(
      schedule,
      publish
        ? `Menerbitkan jadwal hasil Prompt AI "${schedule.title}" (${schedule.slots.length} slot).`
        : `Menyimpan draf jadwal hasil Prompt AI "${schedule.title}" (${schedule.slots.length} slot).`,
    );
    setSelectedId(schedule.id);
    setSelectedClass('ALL');
    setSelectedTeacher('ALL');
    setViewMode('keseluruhan');
  };

  const handleSubmitScheduleMeta = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!sTitle.trim()) {
      notify('warning', 'Judul jadwal wajib diisi.');
      return;
    }
    const now = new Date().toISOString();
    if (editingMeta && activeSchedule) {
      const updated: TeachingSchedule = {
        ...activeSchedule,
        isOfficial: true,
        title: sTitle.trim(),
        academicYear: sYear.trim() || '2026/2027',
        semester: sSemester,
        breakTimes: sBreaks.trim(),
        status: sStatus,
        ...(sStatus === 'final' && !activeSchedule.publishedAt
          ? {
              publishedAt: now,
              publishedByName: user.fullName || user.email || 'Admin',
            }
          : {}),
        updatedAt: now,
      };
      await onSaveSchedule(updated, `Memperbarui informasi jadwal "${updated.title}".`);
    } else {
      const created: TeachingSchedule = {
        id: createSafeId('sch'),
        ownerId: user.uid,
        schoolId,
        isOfficial: true,
        academicYear: sYear.trim() || '2026/2027',
        semester: sSemester,
        title: sTitle.trim(),
        breakTimes: sBreaks.trim(),
        slots: [],
        status: sStatus,
        ...(sStatus === 'final'
          ? {
              publishedAt: now,
              publishedByName: user.fullName || user.email || 'Admin',
            }
          : {}),
        createdAt: now,
        updatedAt: now,
      };
      await onSaveSchedule(created, `Membuat jadwal resmi baru "${created.title}".`);
      setSelectedId(created.id);
    }
    setSchedModalOpen(false);
  };

  const openAddSlot = (dayId = 1, presetClass = '', presetTeacher = '') => {
    if (!isAdmin) return;
    setEditingSlot(null);
    setSlotDay(dayId);
    setSlotPeriod('Jam 1–2');
    setSlotStart('07:30');
    setSlotEnd('08:50');
    setSlotSubject(defaultSubject || user.subject || 'Matematika');
    setSlotClass(presetClass);
    setSlotTeacher(presetTeacher);
    setSlotRoom('');
    setSlotJp(2);
    setSlotModalOpen(true);
  };

  const openEditSlot = (slot: ScheduleSlot) => {
    if (!isAdmin) return;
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
    if (!isAdmin || !activeSchedule) return;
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
    if (!isAdmin || !activeSchedule) return;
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
    if (!isAdmin || !file || !activeSchedule) return;
    try {
      const imported = await parseScheduleImportFile(file);
      if (imported.length === 0) {
        notify('warning', 'Tidak ada baris jadwal yang valid pada file tersebut.');
        return;
      }
      const updated: TeachingSchedule = {
        ...activeSchedule,
        slots: [...activeSchedule.slots, ...imported].slice(0, 600),
        updatedAt: new Date().toISOString(),
      };
      await onSaveSchedule(updated, `Mengimpor ${imported.length} slot dari file ${file.name}.`);
      notify('success', `${imported.length} slot jadwal berhasil diimpor.`);
    } catch (err) {
      console.error(err);
      notify('error', 'Gagal membaca file Excel/CSV. Pastikan format kolom sesuai template.');
    }
  };

  const handleExportExcel = () => {
    if (!activeSchedule) return;
    const ctx = getExportContext();
    void exportScheduleExcel(activeSchedule, user.schoolName, {
      slotsOverride: ctx.slots,
      filterLabel: ctx.filterLabel,
      fileSuffix: ctx.fileSuffix,
      groupBy: ctx.groupBy,
    });
  };

  const renderPrintRows = (list: ScheduleSlot[], colMode: 'all' | 'class' | 'teacher') => {
    if (list.length === 0) {
      return '<tr><td colspan="6" class="text-center">Belum ada jadwal.</td></tr>';
    }
    return [...list]
      .sort((a, b) =>
        a.dayOfWeek !== b.dayOfWeek ? a.dayOfWeek - b.dayOfWeek : a.startTime.localeCompare(b.startTime),
      )
      .map((sl) => {
        const dayLabel = INDO_DAYS.find((d) => d.id === sl.dayOfWeek)?.label || sl.dayOfWeek;
        const fifthCell =
          colMode === 'class'
            ? `<td>${escapeHtml(sl.teacherName || '-')}</td>`
            : colMode === 'teacher'
              ? `<td class="text-center">${escapeHtml(sl.className)}</td>`
              : `<td class="text-center">${escapeHtml(sl.className)}</td><td>${escapeHtml(sl.teacherName || '-')}</td>`;
        return `<tr>
          <td class="text-center">${escapeHtml(dayLabel)}</td>
          <td class="text-center">${escapeHtml(sl.periodLabel)}</td>
          <td class="text-center">${escapeHtml(sl.startTime)}–${escapeHtml(sl.endTime)}</td>
          <td>${escapeHtml(sl.subject)}</td>
          ${fifthCell}
          <td class="text-center">${escapeHtml(sl.room || '-')} (${sl.jp} JP)</td>
        </tr>`;
      })
      .join('');
  };

  const handlePrint = () => {
    if (!activeSchedule) return;
    const ctx = getExportContext();

    if (viewMode === 'per_kelas') {
      const sections = classGroups
        .map(
          (g) => `<div style="margin-bottom:22px;page-break-inside:avoid;">
            <h3 style="margin:0 0 8px 0;font-size:13px;">Kelas: ${escapeHtml(g.key)} — Total ${g.totalJp} JP/minggu</h3>
            <table>
              <thead>
                <tr>
                  <th>Hari</th><th>Jam Ke-</th><th>Waktu</th><th>Mata Pelajaran</th><th>Guru</th><th>Ruang / JP</th>
                </tr>
              </thead>
              <tbody>${renderPrintRows(g.slots, 'class')}</tbody>
            </table>
          </div>`,
        )
        .join('');
      printDocumentWithLetterhead({
        user,
        title: `${activeSchedule.title}${ctx.filterLabel ? ` (${ctx.filterLabel})` : ''}`,
        subtitle: `TA ${activeSchedule.academicYear} · Semester ${activeSchedule.semester}${activeSchedule.breakTimes ? ` · Istirahat: ${activeSchedule.breakTimes}` : ''}`,
        orientation: 'landscape',
        bodyHtml: sections || '<p>Belum ada data kelas.</p>',
      });
      return;
    }

    if (viewMode === 'per_guru') {
      const sections = teacherGroups
        .map(
          (g) => `<div style="margin-bottom:22px;page-break-inside:avoid;">
            <h3 style="margin:0 0 8px 0;font-size:13px;">Guru: ${escapeHtml(g.key)} — Total ${g.totalJp} JP/minggu</h3>
            <table>
              <thead>
                <tr>
                  <th>Hari</th><th>Jam Ke-</th><th>Waktu</th><th>Mata Pelajaran</th><th>Kelas</th><th>Ruang / JP</th>
                </tr>
              </thead>
              <tbody>${renderPrintRows(g.slots, 'teacher')}</tbody>
            </table>
          </div>`,
        )
        .join('');
      printDocumentWithLetterhead({
        user,
        title: `${activeSchedule.title}${ctx.filterLabel ? ` (${ctx.filterLabel})` : ''}`,
        subtitle: `TA ${activeSchedule.academicYear} · Semester ${activeSchedule.semester}${activeSchedule.breakTimes ? ` · Istirahat: ${activeSchedule.breakTimes}` : ''}`,
        orientation: 'landscape',
        bodyHtml: sections || '<p>Belum ada data guru.</p>',
      });
      return;
    }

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
        <tbody>${renderPrintRows(sortedSlots, 'all')}</tbody>
      </table>`,
    });
  };

  const renderGroupCard = (
    group: { key: string; slots: ScheduleSlot[]; totalJp: number },
    mode: 'class' | 'teacher',
  ) => {
    const byDay = new Map<number, ScheduleSlot[]>();
    WEEKDAYS.forEach((d) => byDay.set(d.id, []));
    group.slots.forEach((s) => {
      const list = byDay.get(s.dayOfWeek) || [];
      list.push(s);
      byDay.set(s.dayOfWeek, list);
    });
    const activeDays = WEEKDAYS.filter((d) => (byDay.get(d.id) || []).length > 0);
    const daysToRender = activeDays.length > 0 ? activeDays : WEEKDAYS.slice(0, 5);

    return (
      <div
        key={group.key}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs"
      >
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                mode === 'class'
                  ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                  : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
              }`}
            >
              {mode === 'class' ? <GraduationCap className="w-4 h-4" /> : <Users className="w-4 h-4" />}
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                {mode === 'class' ? `Kelas ${group.key}` : group.key}
              </h4>
              <p className="text-[11px] text-slate-500">
                {group.slots.length} sesi · {group.totalJp} JP/minggu
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {canEditActive && (
              <button
                type="button"
                onClick={() =>
                  openAddSlot(
                    1,
                    mode === 'class' ? group.key : '',
                    mode === 'teacher' && group.key !== 'Tanpa Nama Guru' ? group.key : '',
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-white cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Tambah
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (!activeSchedule) return;
                void exportScheduleExcel(activeSchedule, user.schoolName, {
                  slotsOverride: group.slots,
                  filterLabel: mode === 'class' ? `Kelas ${group.key}` : `Guru ${group.key}`,
                  fileSuffix: mode === 'class' ? `kelas_${group.key}` : `guru_${group.key}`,
                });
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-white cursor-pointer"
            >
              <Download className="w-3 h-3" /> Excel
            </button>
            <button
              type="button"
              onClick={() => {
                if (!activeSchedule) return;
                printDocumentWithLetterhead({
                  user,
                  title: `${activeSchedule.title} — ${mode === 'class' ? `Kelas ${group.key}` : `Guru ${group.key}`}`,
                  subtitle: `TA ${activeSchedule.academicYear} · Semester ${activeSchedule.semester} · Total ${group.totalJp} JP/minggu`,
                  orientation: 'landscape',
                  bodyHtml: `<table>
                    <thead>
                      <tr>
                        <th>Hari</th><th>Jam Ke-</th><th>Waktu</th><th>Mata Pelajaran</th>
                        <th>${mode === 'class' ? 'Guru' : 'Kelas'}</th><th>Ruang / JP</th>
                      </tr>
                    </thead>
                    <tbody>${renderPrintRows(group.slots, mode)}</tbody>
                  </table>`,
                });
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-white cursor-pointer"
            >
              <Printer className="w-3 h-3" /> PDF
            </button>
          </div>
        </div>

        <div className="p-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {daysToRender.map((day) => {
            const list = byDay.get(day.id) || [];
            return (
              <div
                key={day.id}
                className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 overflow-hidden"
              >
                <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200">
                  <span>{day.label}</span>
                  <span className="text-[11px] font-medium text-slate-500">
                    {list.reduce((s, x) => s + x.jp, 0)} JP
                  </span>
                </div>
                <div className="p-2 space-y-1.5">
                  {list.length === 0 ? (
                    <p className="text-[11px] text-slate-400 italic py-2 text-center">—</p>
                  ) : (
                    list.map((slot) => {
                      const hasConflict = conflictSlotIds.has(slot.id);
                      return (
                        <div
                          key={slot.id}
                          className={`rounded-lg border px-2.5 py-2 text-xs ${
                            hasConflict
                              ? 'border-rose-300 bg-rose-50/70 dark:border-rose-800 dark:bg-rose-950/30'
                              : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-indigo-700 dark:text-indigo-300 text-[11px]">
                              {slot.periodLabel} · {slot.startTime}–{slot.endTime}
                            </span>
                            {canEditActive && (
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openEditSlot(slot)}
                                  className="p-1 text-slate-400 hover:text-indigo-600 cursor-pointer"
                                  aria-label="Edit slot"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSlot(slot.id)}
                                  className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                  aria-label="Hapus slot"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                          <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                            {slot.subject}
                          </div>
                          <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-2 mt-0.5">
                            {mode === 'class'
                              ? slot.teacherName && <span>{slot.teacherName}</span>
                              : <span className="font-semibold text-slate-700 dark:text-slate-300">Kelas {slot.className}</span>}
                            {slot.room && <span>R. {slot.room}</span>}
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
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & schedule switcher */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Jadwal Pelajaran Sekolah
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isAdmin
              ? 'Buat jadwal otomatis dengan Prompt AI (dibagi menjadi Keseluruhan, Per Guru, Per Kelas) atau unggah file Jadwal Resmi Sekolah untuk diunduh Guru & BK.'
              : 'Lihat dan unduh jadwal pelajaran resmi sekolah (dokumen resmi maupun jadwal per guru / per kelas) yang diterbitkan oleh Admin.'}
          </p>
        </div>

        {isAdmin ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAiModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shadow-xs"
            >
              <Sparkles className="w-4 h-4" />
              Unggah Prompt Jadwal AI
            </button>
            {onUploadOfficialFile && (
              <button
                type="button"
                onClick={openOfficialUploadModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer shadow-xs"
              >
                <FileUp className="w-4 h-4" />
                Unggah Jadwal Resmi Sekolah
              </button>
            )}
            <button
              type="button"
              onClick={openNewSchedule}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Buat Manual
            </button>
          </div>
        ) : (
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold">
            <Lock className="w-3.5 h-3.5" />
            Hanya Lihat &amp; Unduh
          </div>
        )}
      </div>

      {/* Dokumen Jadwal Resmi Sekolah (PDF / Excel / Gambar / DOCX) */}
      {(visibleOfficialFiles.length > 0 || isAdmin) && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Dokumen Jadwal Resmi Sekolah
              </h3>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                {visibleOfficialFiles.length} file
              </span>
            </div>
            {isAdmin && onUploadOfficialFile && (
              <button
                type="button"
                onClick={openOfficialUploadModal}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                <FileUp className="w-3.5 h-3.5" /> Tambah File Resmi
              </button>
            )}
          </div>

          {visibleOfficialFiles.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Belum ada file jadwal resmi sekolah yang diunggah. Klik <strong>Unggah Jadwal Resmi Sekolah</strong> agar Guru &amp; BK di sekolah ini dapat melihat dan mengunduh file asli (PDF/Excel/Word/Gambar).
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {visibleOfficialFiles.map((fileDoc) => {
                const isConfirmingDel = confirmDeleteFileId === fileDoc.id;
                return (
                  <div
                    key={fileDoc.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                              {fileDoc.title}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {fileDoc.fileName} · {formatFileSize(fileDoc.fileSize)}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                            fileDoc.isPublished
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                          }`}
                        >
                          {fileDoc.isPublished ? 'Diterbitkan' : 'Draf'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        TA {fileDoc.academicYear} · Semester {fileDoc.semester} · Diunggah oleh {fileDoc.uploadedByName}
                        {fileDoc.storageMode === 'indexeddb' ? ' · (Tersimpan lokal di perangkat pengunggah)' : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={loadingFileId === fileDoc.id}
                        onClick={() => handleOpenPreviewFile(fileDoc)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                      >
                        {loadingFileId === fileDoc.id ? (
                          <Loader2 className="w-3.5 h-3.5 text-indigo-600 animate-spin" />
                        ) : (
                          <Eye className="w-3.5 h-3.5 text-indigo-600" />
                        )}{' '}
                        Lihat
                      </button>
                      <button
                        type="button"
                        disabled={loadingFileId === fileDoc.id}
                        onClick={() => handleDownloadOfficialFile(fileDoc)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                      >
                        {loadingFileId === fileDoc.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}{' '}
                        Unduh
                      </button>

                      {isAdmin && onToggleOfficialFilePublish && (
                        <button
                          type="button"
                          onClick={() => onToggleOfficialFilePublish(fileDoc, !fileDoc.isPublished)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
                        >
                          {fileDoc.isPublished ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5 text-amber-600" /> Tarik ke Draf
                            </>
                          ) : (
                            <>
                              <Send className="w-3.5 h-3.5 text-emerald-600" /> Terbitkan
                            </>
                          )}
                        </button>
                      )}

                      {isAdmin && onDeleteOfficialFile && (
                        isConfirmingDel ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteOfficialFile(fileDoc);
                                setConfirmDeleteFileId(null);
                              }}
                              className="px-2 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Ya, Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteFileId(null)}
                              className="px-2 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFileId(fileDoc.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Hapus
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tabs of schedules */}
      {sortedSchedules.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {sortedSchedules.map((sch) => {
            const active = activeSchedule?.id === sch.id;
            return (
              <button
                key={sch.id}
                type="button"
                onClick={() => {
                  setSelectedId(sch.id);
                  setSelectedClass('ALL');
                  setSelectedTeacher('ALL');
                }}
                className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                  active
                    ? 'bg-indigo-50 border-indigo-300 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300'
                }`}
              >
                <Lock className="w-3.5 h-3.5 text-teal-600" />
                <span className="truncate max-w-[220px]">{sch.title}</span>
                <span className="text-[10px] opacity-75">
                  ({sch.status === 'final' ? 'Diterbitkan' : 'Draf'} · {sch.slots.length} slot)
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
            {isAdmin
              ? 'Belum ada jadwal pelajaran resmi sekolah'
              : 'Belum ada jadwal pelajaran yang diterbitkan Admin'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {isAdmin
              ? 'Klik "Unggah Prompt Jadwal AI" untuk membuat jadwal otomatis (dibagi menjadi Keseluruhan, Per Guru, dan Per Kelas), atau klik "Unggah Jadwal Resmi Sekolah" untuk membagikan file asli.'
              : 'Admin sekolah belum menerbitkan jadwal interaktif. Anda tetap dapat mengunduh file pada bagian Dokumen Jadwal Resmi Sekolah di atas jika sudah tersedia.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Active schedule toolbar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    {activeSchedule.title}
                  </h3>
                  <span
                    className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${ADMIN_STATUS_META[activeSchedule.status].badgeClass}`}
                  >
                    {activeSchedule.status === 'final'
                      ? 'Diterbitkan'
                      : ADMIN_STATUS_META[activeSchedule.status].label}
                  </span>
                  {activeSchedule.sourceFileName && (
                    <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                      AI: {activeSchedule.sourceFileName}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  TA {activeSchedule.academicYear} · Semester {activeSchedule.semester} ·{' '}
                  <strong className="text-slate-700 dark:text-slate-200">{classList.length} kelas</strong> ·{' '}
                  <strong className="text-slate-700 dark:text-slate-200">{teacherList.length} guru</strong> ·{' '}
                  <strong className="text-slate-700 dark:text-slate-200">{totalJp} JP/minggu</strong>
                  {activeSchedule.breakTimes ? ` · Istirahat: ${activeSchedule.breakTimes}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Excel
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
                  <>
                    <button
                      type="button"
                      onClick={handleTogglePublish}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        activeSchedule.status === 'final'
                          ? 'border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      {activeSchedule.status === 'final' ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" /> Tarik ke Draf
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" /> Terbitkan ke Guru/BK
                        </>
                      )}
                    </button>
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
                      Impor CSV/XLSX
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".xlsx,.csv,.txt"
                      className="hidden"
                      onChange={handleImportFile}
                    />
                    <button
                      type="button"
                      onClick={() => onDeleteSchedule(activeSchedule.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* 3 Main View Tabs: Jadwal Keseluruhan, Jadwal Per Guru, Jadwal Per Kelas */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800">
                {(
                  [
                    { id: 'keseluruhan', label: 'Jadwal Keseluruhan', icon: LayoutGrid },
                    { id: 'per_guru', label: 'Jadwal Per Guru', icon: Users },
                    { id: 'per_kelas', label: 'Jadwal Per Kelas', icon: GraduationCap },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => switchViewMode(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        viewMode === tab.id
                          ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-xs'
                          : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {viewMode === 'keseluruhan' && (
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setOverallDisplay('grid')}
                    className={`px-2.5 py-1 rounded-md flex items-center gap-1 cursor-pointer ${
                      overallDisplay === 'grid' ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    <CalendarRange className="w-3 h-3" /> Grid Hari
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverallDisplay('list')}
                    className={`px-2.5 py-1 rounded-md flex items-center gap-1 cursor-pointer ${
                      overallDisplay === 'list' ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    <List className="w-3 h-3" /> Tabel
                  </button>
                </div>
              )}

              {viewMode === 'per_kelas' && classList.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-xs font-semibold text-slate-500">Filter Kelas:</label>
                  <select
                    value={activeClassSelection}
                    onChange={(e) => setSelectedClass(e.target.value)}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
                  >
                    <option value="ALL">Semua Kelas ({classList.length})</option>
                    {classList.map((cls) => (
                      <option key={cls} value={cls}>
                        Kelas {cls}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {viewMode === 'per_guru' && teacherList.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      value={teacherSearch}
                      onChange={(e) => {
                        setTeacherSearch(e.target.value);
                        setSelectedTeacher('ALL');
                      }}
                      placeholder="Cari nama guru..."
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs w-44"
                    />
                  </div>
                  <select
                    value={activeTeacherSelection}
                    onChange={(e) => setSelectedTeacher(e.target.value)}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
                  >
                    <option value="ALL">Semua Guru ({teacherList.length})</option>
                    {teacherList.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {!isAdmin && (
            <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50 dark:bg-sky-950/30 px-4 py-2.5 text-xs text-sky-800 dark:text-sky-300 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                Jadwal resmi sekolah dikelola dan diterbitkan oleh Admin. Anda dapat memfilter <strong>Per Kelas</strong> / <strong>Per Guru</strong> serta mengunduh Excel atau PDF.
              </span>
            </div>
          )}

          {isAdmin && activeSchedule.status !== 'final' && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-300 flex items-center justify-between gap-2 flex-wrap">
              <span>
                Jadwal ini masih berstatus <strong>Draf</strong> dan belum terlihat oleh Guru Mapel &amp; BK.
              </span>
              <button
                type="button"
                onClick={handleTogglePublish}
                className="inline-flex items-center gap-1 font-bold underline cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Terbitkan sekarang
              </button>
            </div>
          )}

          {/* Conflict warnings */}
          {isAdmin && conflicts.length > 0 && (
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

          {/* Views */}
          {viewMode === 'per_kelas' && (
            <div className="space-y-4">
              {classGroups.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 rounded-2xl p-8 text-center text-xs text-slate-500">
                  Belum ada slot jadwal per kelas.
                </div>
              ) : (
                classGroups.map((g) => renderGroupCard(g, 'class'))
              )}
            </div>
          )}

          {viewMode === 'per_guru' && (
            <div className="space-y-4">
              {teacherGroups.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 rounded-2xl p-8 text-center text-xs text-slate-500">
                  {teacherSearch.trim()
                    ? `Tidak ditemukan guru dengan kata kunci "${teacherSearch}".`
                    : 'Belum ada data nama guru pada jadwal ini.'}
                </div>
              ) : (
                teacherGroups.map((g) => renderGroupCard(g, 'teacher'))
              )}
            </div>
          )}

          {viewMode === 'keseluruhan' && overallDisplay === 'grid' && (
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
          )}

          {viewMode === 'keseluruhan' && overallDisplay === 'list' && (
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

          {isAdmin && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Format impor langsung Excel/CSV: kolom berurutan <code>Hari</code>, <code>Jam Ke-</code>,{' '}
              <code>Waktu (07:30-08:50)</code>, <code>Mapel</code>, <code>Kelas</code>,{' '}
              <code>Guru</code>, <code>Ruang</code>, <code>JP</code>. Untuk penyusunan otomatis dari teks, gunakan tombol <strong>Unggah Prompt Jadwal AI</strong>.
            </p>
          )}
        </div>
      )}

      {/* Modal: Unggah Jadwal Resmi Sekolah (Admin only) */}
      {isAdmin && uploadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]">
          <form
            onSubmit={handleSubmitOfficialFile}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                  <FileUp className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-white">
                    Unggah Jadwal Resmi Sekolah
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    File akan tampil dan dapat diunduh oleh Guru &amp; BK di sekolah ini.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                disabled={upSaving}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <input
                ref={officialFileInputRef}
                type="file"
                accept=".pdf,.docx,.xlsx,.xls,.csv,.jpg,.jpeg,.png"
                className="hidden"
                onChange={handlePickOfficialFile}
              />
              <button
                type="button"
                onClick={() => officialFileInputRef.current?.click()}
                className={`w-full rounded-xl border-2 border-dashed p-5 text-center transition cursor-pointer ${
                  upFile
                    ? 'border-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20'
                    : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30 hover:border-emerald-400'
                }`}
              >
                {upFile ? (
                  <div className="space-y-1">
                    <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto" />
                    <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                      {upFile.name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {formatFileSize(upFile.size)} · Klik untuk mengganti file
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <Upload className="w-6 h-6 text-slate-400 mx-auto" />
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Pilih file Jadwal Resmi Sekolah
                    </p>
                    <p className="text-[11px] text-slate-500">
                      PDF, Excel (.xlsx/.xls), CSV, Word (.docx), JPG, PNG — Maks. 10 MB
                    </p>
                  </div>
                )}
              </button>

              <div>
                <label className="block text-xs font-semibold mb-1">Judul Dokumen</label>
                <input
                  value={upTitle}
                  onChange={(e) => setUpTitle(e.target.value)}
                  placeholder="Contoh: SK & Jadwal Pelajaran Semester Genap 2026/2027"
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Tahun Pelajaran</label>
                  <input
                    value={upYear}
                    onChange={(e) => setUpYear(e.target.value)}
                    placeholder="2026/2027"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Semester</label>
                  <select
                    value={upSemester}
                    onChange={(e) => setUpSemester(e.target.value as Semester)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={upPublish}
                  onChange={(e) => setUpPublish(e.target.checked)}
                />
                Langsung terbitkan agar terlihat &amp; dapat diunduh Guru/BK sekolah ini
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                disabled={upSaving}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={upSaving || !upFile}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {upSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Mengunggah...
                  </>
                ) : (
                  <>
                    <FileUp className="w-4 h-4" /> Unggah &amp; Simpan
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Inline Preview Dokumen Jadwal Resmi (no window.open) */}
      {previewFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/65 backdrop-blur-[2px]">
          <div className="w-full max-w-5xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {previewFile.doc.title}
                </h3>
                <p className="text-[11px] text-slate-500 truncate">
                  {previewFile.doc.fileName} · {formatFileSize(previewFile.doc.fileSize)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownloadOfficialFile(previewFile.doc)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Unduh
                </button>
                <button
                  type="button"
                  onClick={closePreviewFile}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Tutup pratinjau"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-slate-100 dark:bg-slate-950 p-4 flex items-center justify-center min-h-[420px]">
              {/\.pdf$/i.test(previewFile.doc.fileName) || previewFile.doc.mimeType === 'application/pdf' ? (
                <PdfCanvasViewer
                  blob={previewFile.blob}
                  url={previewFile.url}
                  fileName={previewFile.doc.fileName}
                  onDownload={() => handleDownloadOfficialFile(previewFile.doc)}
                />
              ) : /\.(png|jpe?g|webp)$/i.test(previewFile.doc.fileName) || previewFile.doc.mimeType.startsWith('image/') ? (
                <img
                  src={previewFile.url}
                  alt={previewFile.doc.title}
                  className="max-w-full max-h-[72vh] rounded-lg shadow-md object-contain"
                />
              ) : (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-8 text-center max-w-md space-y-3">
                  <FileText className="w-10 h-10 text-emerald-600 mx-auto" />
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    Pratinjau langsung tidak tersedia untuk format ini
                  </p>
                  <p className="text-xs text-slate-500">
                    Klik tombol <strong>Unduh</strong> untuk membuka file <strong>{previewFile.doc.fileName}</strong> di aplikasi Excel/Word pada perangkat Anda.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleDownloadOfficialFile(previewFile.doc)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Download className="w-4 h-4" /> Unduh File Sekarang
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: AI Schedule Analyzer (Admin only) */}
      {isAdmin && (
        <ScheduleAnalyzerModal
          open={aiModalOpen}
          onClose={() => setAiModalOpen(false)}
          user={user}
          defaultAcademicYear={activeCalendar?.academicYear || '2026/2027'}
          defaultSemester={activeCalendar?.semester || 'Ganjil'}
          existingSchedule={activeSchedule}
          onSaveSchedule={handleSaveFromAi}
          notify={notify}
        />
      )}

      {/* Modal: Schedule metadata (Admin only) */}
      {isAdmin && schedModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={handleSubmitScheduleMeta}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display font-bold text-base">
                {editingMeta ? 'Edit Informasi Jadwal Resmi' : 'Jadwal Resmi Sekolah Baru'}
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
                <label className="block text-xs font-semibold mb-1">Status Publikasi</label>
                <select
                  value={sStatus}
                  onChange={(e) => setSStatus(e.target.value as AdminDocStatus)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="draft">Draf (Hanya Admin)</option>
                  <option value="review">Perlu diperiksa (Hanya Admin)</option>
                  <option value="final">Diterbitkan / Final (Terlihat oleh Guru &amp; BK)</option>
                  <option value="needs_update">Perlu diperbarui (Hanya Admin)</option>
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

      {/* Modal: Slot CRUD (Admin only) */}
      {isAdmin && slotModalOpen && (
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
