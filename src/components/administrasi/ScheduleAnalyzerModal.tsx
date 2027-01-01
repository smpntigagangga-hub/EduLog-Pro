import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  GraduationCap,
  LayoutGrid,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trash2,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { getAuthBearerHeaders } from '../../lib/firebase';
import {
  createSafeId,
  type ScheduleAnalysisResult,
  type ScheduleSlot,
  type Semester,
  type TeachingSchedule,
  type UserProfile,
} from '../../types/edulog';
import {
  INDO_DAYS,
  detectScheduleConflicts,
  resolveSchoolId,
  splitScheduleTeachers,
} from '../../utils/adminCalc';

interface ScheduleAnalyzerModalProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
  defaultAcademicYear: string;
  defaultSemester: Semester;
  existingSchedule: TeachingSchedule | null;
  onSaveSchedule: (schedule: TeachingSchedule, publish: boolean) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

type ModalStep = 'prompt' | 'review';
type ReviewTab = 'keseluruhan' | 'per_guru' | 'per_kelas';

const WEEKDAYS = INDO_DAYS.filter((d) => d.id <= 6);

const PROMPT_TEMPLATES: Array<{ label: string; desc: string; prompt: string }> = [
  {
    label: 'SMP 6 Hari',
    desc: 'Senin–Sabtu, 3 rombel (VII-A, VIII-A, IX-A), jam 07:30–12:30',
    prompt: `Buatkan jadwal pelajaran SMP Semester Ganjil hari Senin sampai Sabtu.
Jam belajar: 07:30–12:30 (1 JP = 40 menit), Istirahat 09:30–10:00.
Kelas: VII-A, VIII-A, IX-A.
Daftar guru dan mata pelajaran:
- Bahasa Indonesia: Ibu Siti Aminah, S.Pd. (4 JP/kelas/minggu)
- Matematika: Bapak Budi Santoso, S.Pd. (4 JP/kelas/minggu)
- IPA: Ibu Rina Kartika, S.Pd. (4 JP/kelas/minggu)
- Bahasa Inggris: Bapak Ahmad Fauzi, S.Pd. (3 JP/kelas/minggu)
- IPS: Ibu Dewi Lestari, S.Pd. (3 JP/kelas/minggu)
- PABP: Bapak H. Rahman, S.Ag. (2 JP/kelas/minggu)
- Pendidikan Pancasila: Ibu Sri Wahyuni, S.Pd. (2 JP/kelas/minggu)
- PJOK: Bapak Dedi Kurniawan, S.Pd. (2 JP/kelas/minggu)
- Informatika: Bapak Agos Sarada, S.Kom. (2 JP/kelas/minggu)
- Seni Budaya: Ibu Nely Hermawati, S.Pd. (2 JP/kelas/minggu)
Pastikan tidak ada bentrok guru di hari dan jam yang sama.`,
  },
  {
    label: 'SMA 5 Hari',
    desc: 'Senin–Jumat, kelas X-1 & XI-1, pulang 15:00',
    prompt: `Buatkan jadwal pelajaran SMA 5 hari sekolah (Senin–Jumat).
Jam belajar: 07:00–15:00 (1 JP = 45 menit). Istirahat 1: 09:15–09:30, Istirahat 2/ISHOMA: 12:00–12:45. Hari Jumat pulang 11:30.
Kelas: X-1, XI-1.
Mapel & guru:
- Matematika Wajib: Bapak Hendra Wijaya, M.Pd. (4 JP/kelas)
- Bahasa Indonesia: Ibu Laila Sari, S.Pd. (4 JP/kelas)
- Bahasa Inggris: Ibu Maya Putri, S.Pd. (3 JP/kelas)
- Fisika: Bapak Ardiansyah, S.Pd. (3 JP/kelas)
- Kimia: Ibu Wulandari, S.Pd. (3 JP/kelas)
- Biologi: Ibu Fitriani, S.Pd. (3 JP/kelas)
- Sejarah: Bapak Gunawan, S.Pd. (2 JP/kelas)
- PABP: Bapak Ust. Karim, S.Ag. (2 JP/kelas)
- PJOK: Bapak Rizky Pratama, S.Pd. (2 JP/kelas)
- Informatika: Bapak Fajar Nugroho, S.Kom. (2 JP/kelas)
Sebar mapel eksakta merata dan jangan sampai ada guru bentrok.`,
  },
  {
    label: 'SD Tematik',
    desc: 'Senin–Sabtu, kelas 4A & 5A dengan guru kelas & mapel',
    prompt: `Buatkan jadwal pelajaran SD hari Senin–Sabtu.
Jam belajar: 07:15–12:00 (1 JP = 35 menit). Istirahat: 09:35–09:55.
Kelas: 4A dan 5A.
Wali kelas & mapel:
- Kelas 4A: Ibu Ani Marlina, S.Pd. (Bahasa Indonesia 4 JP, Matematika 4 JP, IPAS 4 JP, Pendidikan Pancasila 2 JP, Seni Budaya 2 JP)
- Kelas 5A: Bapak Taufik Hidayat, S.Pd. (Bahasa Indonesia 4 JP, Matematika 4 JP, IPAS 4 JP, Pendidikan Pancasila 2 JP, Seni Budaya 2 JP)
- Guru Agama (PABP): Ibu Nuraini, S.Pd.I. (3 JP/kelas)
- Guru PJOK: Bapak Eko Prasetyo, S.Pd. (3 JP/kelas)
- Guru Bahasa Inggris: Ibu Clara, S.Pd. (2 JP/kelas)
Hindari bentrok guru agama, PJOK, dan bahasa Inggris antar kelas.`,
  },
];

export function ScheduleAnalyzerModal({
  open,
  onClose,
  user,
  defaultAcademicYear,
  defaultSemester,
  existingSchedule,
  onSaveSchedule,
  notify,
}: ScheduleAnalyzerModalProps) {
  const schoolId = resolveSchoolId(user);

  const [step, setStep] = useState<ModalStep>('prompt');
  const [reviewTab, setReviewTab] = useState<ReviewTab>('keseluruhan');
  const [promptText, setPromptText] = useState('');

  const [titleHint, setTitleHint] = useState('');
  const [academicYearHint, setAcademicYearHint] = useState(defaultAcademicYear || '2026/2027');
  const [semesterHint, setSemesterHint] = useState<Semester>(defaultSemester || 'Ganjil');
  const [saveMode, setSaveMode] = useState<'new' | 'merge'>('new');

  const [isGenerating, setIsGenerating] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Review state
  const [resultTitle, setResultTitle] = useState('');
  const [resultYear, setResultYear] = useState(defaultAcademicYear || '2026/2027');
  const [resultSemester, setResultSemester] = useState<Semester>(defaultSemester || 'Ganjil');
  const [resultBreakTimes, setResultBreakTimes] = useState('');
  const [resultSummary, setResultSummary] = useState('');
  const [resultWarnings, setResultWarnings] = useState<string[]>([]);
  const [slots, setSlots] = useState<ScheduleSlot[]>([]);
  const [selectedTeacherFilter, setSelectedTeacherFilter] = useState('ALL');
  const [selectedClassFilter, setSelectedClassFilter] = useState('ALL');

  useEffect(() => {
    if (!open) return;
    setStep('prompt');
    setReviewTab('keseluruhan');
    setPromptText('');
    setTitleHint('');
    setAcademicYearHint(defaultAcademicYear || '2026/2027');
    setSemesterHint(defaultSemester || 'Ganjil');
    setSaveMode('new');
    setIsGenerating(false);
    setElapsedSeconds(0);
    setErrorMsg('');
    setIsSaving(false);
    setResultTitle('');
    setResultYear(defaultAcademicYear || '2026/2027');
    setResultSemester(defaultSemester || 'Ganjil');
    setResultBreakTimes('');
    setResultSummary('');
    setResultWarnings([]);
    setSlots([]);
    setSelectedTeacherFilter('ALL');
    setSelectedClassFilter('ALL');
  }, [open, defaultAcademicYear, defaultSemester]);

  useEffect(() => {
    if (!isGenerating) return;
    const timer = window.setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [isGenerating]);

  const detectedClasses = useMemo(
    () =>
      Array.from(new Set(slots.map((s) => s.className.trim()).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, 'id', { numeric: true }),
      ),
    [slots],
  );

  const detectedTeachers = useMemo(
    () =>
      Array.from(new Set(slots.flatMap((s) => splitScheduleTeachers(s.teacherName)))).sort((a, b) =>
        a.localeCompare(b, 'id'),
      ),
    [slots],
  );

  const dayCoverage = useMemo(() => {
    const counts = new Map<number, number>();
    slots.forEach((s) => counts.set(s.dayOfWeek, (counts.get(s.dayOfWeek) || 0) + 1));
    return WEEKDAYS.map((d) => ({
      id: d.id,
      label: d.label,
      count: counts.get(d.id) || 0,
    }));
  }, [slots]);

  const conflicts = useMemo(() => detectScheduleConflicts(slots), [slots]);

  const sortedSlots = useMemo(
    () =>
      [...slots].sort(
        (a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime),
      ),
    [slots],
  );

  const teacherGroups = useMemo(() => {
    const target = selectedTeacherFilter === 'ALL' ? detectedTeachers : [selectedTeacherFilter];
    return target.map((teacher) => {
      const list = sortedSlots.filter((s) => splitScheduleTeachers(s.teacherName).includes(teacher));
      return {
        key: teacher,
        slots: list,
        totalJp: list.reduce((sum, x) => sum + (x.jp || 0), 0),
      };
    });
  }, [detectedTeachers, selectedTeacherFilter, sortedSlots]);

  const classGroups = useMemo(() => {
    const target = selectedClassFilter === 'ALL' ? detectedClasses : [selectedClassFilter];
    return target.map((cls) => {
      const list = sortedSlots.filter((s) => s.className.trim() === cls);
      return {
        key: cls,
        slots: list,
        totalJp: list.reduce((sum, x) => sum + (x.jp || 0), 0),
      };
    });
  }, [detectedClasses, selectedClassFilter, sortedSlots]);

  const runPromptGeneration = async () => {
    const cleaned = promptText.trim();
    if (cleaned.length < 15) {
      setErrorMsg('Tuliskan instruksi jadwal minimal 15 karakter (cantumkan hari, jam, kelas, mapel, dan guru).');
      return;
    }

    setIsGenerating(true);
    setElapsedSeconds(0);
    setErrorMsg('');

    try {
      const authHeaders = await getAuthBearerHeaders();
      const res = await fetch('/api/schedule/generate-from-prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          prompt: cleaned,
          titleHint: titleHint.trim(),
          academicYearHint: academicYearHint.trim() || '2026/2027',
          semesterHint,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status === 405) {
          throw new Error(
            'Endpoint AI Jadwal (/api/schedule/generate-from-prompt) belum tersedia pada hosting statis ini (HTTP 405).',
          );
        }
        throw new Error(data?.error || data?.message || `Server mengembalikan status HTTP ${res.status}.`);
      }

      const analysis = (data?.result || null) as ScheduleAnalysisResult | null;
      const incomingSlots = Array.isArray(analysis?.slots) ? analysis.slots : [];
      if (!analysis || incomingSlots.length === 0) {
        throw new Error(
          'AI belum berhasil menyusun slot jadwal dari prompt tersebut. Coba perjelas daftar kelas, hari, jam, dan guru.',
        );
      }

      setResultTitle(
        analysis.title ||
          titleHint.trim() ||
          `Jadwal Pelajaran ${academicYearHint} (${semesterHint})`,
      );
      setResultYear(analysis.academicYear || academicYearHint.trim() || '2026/2027');
      setResultSemester(analysis.semester === 'Genap' ? 'Genap' : 'Ganjil');
      setResultBreakTimes(analysis.breakTimes || '');
      setResultSummary(
        analysis.summary || `Berhasil menyusun ${incomingSlots.length} slot jadwal dari prompt AI.`,
      );
      setResultWarnings(Array.isArray(analysis.warnings) ? analysis.warnings : []);
      setSlots(incomingSlots);
      setSelectedTeacherFilter('ALL');
      setSelectedClassFilter('ALL');
      setReviewTab('keseluruhan');
      setStep('review');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal membuat jadwal pelajaran menggunakan AI.',
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const updateSlotField = (id: string, patch: Partial<ScheduleSlot>) => {
    setSlots((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const removeSlot = (id: string) => {
    setSlots((prev) => prev.filter((s) => s.id !== id));
  };

  const addManualSlot = () => {
    const newSlot: ScheduleSlot = {
      id: createSafeId('sl_ai_m'),
      dayOfWeek: 1,
      periodLabel: 'Jam 1–2',
      startTime: '07:30',
      endTime: '08:50',
      subject: '',
      className: detectedClasses[0] || '',
      teacherName: '',
      room: '',
      jp: 2,
    };
    setSlots((prev) => [newSlot, ...prev]);
  };

  const handleCommit = async (publish: boolean) => {
    const cleanedSlots = slots
      .map((s) => ({
        ...s,
        periodLabel: s.periodLabel.trim() || 'Jam 1',
        startTime: s.startTime.trim() || '07:30',
        endTime: s.endTime.trim() || s.startTime.trim() || '07:30',
        subject: s.subject.trim(),
        className: s.className.trim(),
        teacherName: s.teacherName?.trim() || undefined,
        room: s.room?.trim() || undefined,
        jp: Math.max(1, Math.min(12, Math.round(Number(s.jp) || 1))),
      }))
      .filter((s) => s.subject && s.className);

    if (cleanedSlots.length === 0) {
      notify('error', 'Minimal 1 slot dengan Mata Pelajaran dan Kelas terisi wajib ada.');
      return;
    }

    setIsSaving(true);
    try {
      const now = new Date().toISOString();
      const useMerge = saveMode === 'merge' && existingSchedule && existingSchedule.isOfficial;
      const mergedSlots = useMerge
        ? [...existingSchedule.slots, ...cleanedSlots].slice(0, 600)
        : cleanedSlots.slice(0, 600);

      const finalStatus = publish ? 'final' : 'draft';
      const payload: TeachingSchedule = useMerge
        ? {
            ...existingSchedule,
            title: resultTitle.trim() || existingSchedule.title,
            academicYear: resultYear.trim() || existingSchedule.academicYear,
            semester: resultSemester,
            breakTimes: resultBreakTimes.trim() || existingSchedule.breakTimes,
            slots: mergedSlots,
            status: finalStatus,
            sourceFileName: 'Prompt Jadwal AI',
            aiSummary: resultSummary.slice(0, 900) || existingSchedule.aiSummary,
            ...(publish
              ? {
                  publishedAt: now,
                  publishedByName: user.fullName || user.email || 'Admin',
                }
              : {}),
            updatedAt: now,
          }
        : {
            id: createSafeId('sch'),
            ownerId: user.uid,
            schoolId,
            isOfficial: true,
            title: resultTitle.trim() || `Jadwal Pelajaran ${resultYear} (${resultSemester})`,
            academicYear: resultYear.trim() || '2026/2027',
            semester: resultSemester,
            breakTimes: resultBreakTimes.trim() || undefined,
            slots: mergedSlots,
            status: finalStatus,
            sourceFileName: 'Prompt Jadwal AI',
            aiSummary: resultSummary.slice(0, 900) || undefined,
            ...(publish
              ? {
                  publishedAt: now,
                  publishedByName: user.fullName || user.email || 'Admin',
                }
              : {}),
            createdAt: now,
            updatedAt: now,
          };

      await onSaveSchedule(payload, publish);
      onClose();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan jadwal hasil AI.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!open) return null;

  const renderPreviewGroupCards = (
    groups: Array<{ key: string; slots: ScheduleSlot[]; totalJp: number }>,
    mode: 'teacher' | 'class',
  ) => {
    if (groups.length === 0) {
      return (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500">
          {mode === 'teacher' ? 'Belum ada nama guru pada jadwal.' : 'Belum ada data kelas pada jadwal.'}
        </div>
      );
    }
    return (
      <div className="max-h-[380px] overflow-y-auto space-y-3 pr-1">
        {groups.map((group) => (
          <div
            key={group.key}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden"
          >
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {mode === 'teacher' ? (
                  <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <GraduationCap className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                )}
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  {mode === 'class' ? `Kelas ${group.key}` : group.key}
                </span>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                {group.slots.length} sesi · {group.totalJp} JP
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50/50 dark:bg-slate-800/30 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">Hari</th>
                    <th className="px-3 py-2 text-left font-semibold">Jam / Waktu</th>
                    <th className="px-3 py-2 text-left font-semibold">Mata Pelajaran</th>
                    <th className="px-3 py-2 text-left font-semibold">
                      {mode === 'class' ? 'Guru' : 'Kelas'}
                    </th>
                    <th className="px-3 py-2 text-center font-semibold">JP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {group.slots.map((slot) => (
                    <tr key={slot.id}>
                      <td className="px-3 py-1.5 font-semibold text-slate-800 dark:text-slate-200">
                        {WEEKDAYS.find((d) => d.id === slot.dayOfWeek)?.label || slot.dayOfWeek}
                      </td>
                      <td className="px-3 py-1.5 tabular-nums text-slate-600 dark:text-slate-300">
                        {slot.periodLabel} · {slot.startTime}–{slot.endTime}
                      </td>
                      <td className="px-3 py-1.5 font-semibold text-slate-900 dark:text-white">
                        {slot.subject}
                      </td>
                      <td className="px-3 py-1.5 text-slate-600 dark:text-slate-300">
                        {mode === 'class' ? slot.teacherName || '-' : `Kelas ${slot.className}`}
                      </td>
                      <td className="px-3 py-1.5 text-center font-semibold">{slot.jp}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px] sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-indigo-50/80 to-white dark:from-indigo-950/40 dark:to-slate-900 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Unggah Prompt Jadwal AI
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {step === 'prompt'
                  ? 'Tuliskan instruksi jadwal sekolah dalam bahasa biasa — AI akan membaginya otomatis menjadi Jadwal Keseluruhan, Per Guru, dan Per Kelas.'
                  : 'Periksa hasil penyusunan dalam 3 tampilan (Keseluruhan, Per Guru, Per Kelas) sebelum disimpan atau diterbitkan.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating || isSaving}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-40 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {step === 'prompt' && (
            <div className="space-y-4">
              {/* Quick Templates */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Wand2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  Pilih Contoh Prompt Cepat (Opsional):
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {PROMPT_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() => {
                        setPromptText(tpl.prompt);
                        setErrorMsg('');
                      }}
                      className="text-left rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:border-indigo-400 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 p-3 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        {tpl.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                        {tpl.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Metadata inputs */}
              <div className="grid gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30 p-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Judul Jadwal (Opsional)
                  </label>
                  <input
                    value={titleHint}
                    onChange={(e) => setTitleHint(e.target.value)}
                    placeholder="Contoh: Jadwal Pelajaran Semester Ganjil 2026/2027"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Tahun Pelajaran
                  </label>
                  <input
                    value={academicYearHint}
                    onChange={(e) => setAcademicYearHint(e.target.value)}
                    placeholder="2026/2027"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Semester
                  </label>
                  <select
                    value={semesterHint}
                    onChange={(e) => setSemesterHint(e.target.value as Semester)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
                  >
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </div>
                {existingSchedule && existingSchedule.isOfficial && (
                  <div className="sm:col-span-2 lg:col-span-4">
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Cara Penyimpanan
                    </label>
                    <div className="flex flex-wrap gap-3 text-xs">
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                        <input
                          type="radio"
                          checked={saveMode === 'new'}
                          onChange={() => setSaveMode('new')}
                        />
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          Buat dokumen Jadwal Resmi baru
                        </span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                        <input
                          type="radio"
                          checked={saveMode === 'merge'}
                          onChange={() => setSaveMode('merge')}
                        />
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          Tambahkan ke jadwal aktif ({existingSchedule.title})
                        </span>
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Main Prompt Textarea */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Prompt Instruksi Jadwal Sekolah
                  </label>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {promptText.length.toLocaleString('id-ID')} karakter
                  </span>
                </div>
                <textarea
                  rows={10}
                  value={promptText}
                  onChange={(e) => {
                    setPromptText(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder={`Tuliskan detail jadwal sekolah Anda di sini...\nContoh:\n- Hari belajar: Senin s.d. Sabtu, jam 07:30–12:30 (1 JP = 40 menit), Istirahat 09:30–10:00\n- Kelas: VII-A, VII-B, VIII-A\n- Daftar Guru & Mata Pelajaran serta jumlah JP per minggu\n- Aturan khusus (misal: upacara Senin jam 1, tidak boleh bentrok guru, dll.)`}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-4 text-sm text-slate-900 dark:text-slate-100 leading-relaxed outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
                />
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-800 dark:text-rose-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {isGenerating && (
                <div className="flex items-center gap-3 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50 dark:bg-indigo-950/40 px-4 py-3 text-sm text-indigo-800 dark:text-indigo-200">
                  <Loader2 className="h-5 w-5 animate-spin shrink-0" />
                  <div>
                    <p className="font-semibold">
                      AI sedang menyusun jadwal keseluruhan, per guru, dan per kelas...
                    </p>
                    <p className="text-xs opacity-80">
                      Waktu berjalan: {elapsedSeconds} detik (biasanya selesai dalam 10–35 detik).
                    </p>
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 p-3.5 text-xs text-slate-600 dark:text-slate-400">
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  Tips agar hasil jadwal AI rapi dan bebas bentrok:
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  <li>Cantumkan daftar hari aktif, jam mulai–selesai, durasi 1 JP, dan waktu istirahat.</li>
                  <li>Sebutkan daftar kelas/rombel serta nama guru pengampu beserta mata pelajarannya.</li>
                  <li>Setelah AI selesai, Anda bisa meninjau <strong>Jadwal Keseluruhan</strong>, <strong>Jadwal Per Guru</strong>, dan <strong>Jadwal Per Kelas</strong> lalu menyunting baris mana pun sebelum diterbitkan.</li>
                </ul>
              </div>
            </div>
          )}

          {step === 'review' && (
            <div className="space-y-4">
              {/* Summary banner */}
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <div>
                      <p className="text-sm font-bold text-emerald-950 dark:text-emerald-100">
                        {slots.length} slot jadwal berhasil disusun dari Prompt AI
                      </p>
                      <p className="mt-0.5 text-xs text-emerald-900/90 dark:text-emerald-200/80">
                        {resultSummary}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep('prompt')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Ubah Prompt
                  </button>
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <div className="flex items-center gap-2 rounded-lg bg-white/90 dark:bg-slate-900/80 px-3 py-2 text-xs">
                    <GraduationCap className="h-4 w-4 text-indigo-600" />
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {detectedClasses.length} Kelas
                    </span>
                    <span className="truncate text-slate-500">
                      {detectedClasses.slice(0, 4).join(', ')}
                      {detectedClasses.length > 4 ? '…' : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg bg-white/90 dark:bg-slate-900/80 px-3 py-2 text-xs">
                    <Users className="h-4 w-4 text-emerald-600" />
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {detectedTeachers.length} Guru
                    </span>
                    <span className="truncate text-slate-500">
                      {detectedTeachers.length > 0
                        ? `${detectedTeachers.slice(0, 2).join(', ')}${detectedTeachers.length > 2 ? '…' : ''}`
                        : 'Tanpa nama guru'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg bg-white/90 dark:bg-slate-900/80 px-3 py-2 text-xs">
                    <AlertTriangle
                      className={`h-4 w-4 ${conflicts.length > 0 ? 'text-amber-600' : 'text-slate-400'}`}
                    />
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {conflicts.length} Potensi Bentrok
                    </span>
                    <span className="text-slate-500">
                      {conflicts.length === 0 ? 'Aman' : 'Periksa jam/kelas'}
                    </span>
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {dayCoverage.map((d) => (
                    <span
                      key={d.id}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        d.count > 0
                          ? 'bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {d.label}: {d.count} blok
                    </span>
                  ))}
                </div>
              </div>

              {resultWarnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
                  <p className="font-semibold">Catatan dari AI:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {resultWarnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Metadata fields */}
              <div className="grid gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Judul Jadwal Resmi
                  </label>
                  <input
                    value={resultTitle}
                    onChange={(e) => setResultTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Tahun Pelajaran
                  </label>
                  <input
                    value={resultYear}
                    onChange={(e) => setResultYear(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Semester
                  </label>
                  <select
                    value={resultSemester}
                    onChange={(e) => setResultSemester(e.target.value as Semester)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-500"
                  >
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </div>
                <div className="sm:col-span-2 lg:col-span-4">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Keterangan Jam Istirahat
                  </label>
                  <input
                    value={resultBreakTimes}
                    onChange={(e) => setResultBreakTimes(e.target.value)}
                    placeholder="Contoh: Istirahat 1: 09:30–09:45 • Istirahat 2: 12:00–12:30"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* 3 Required Preview Tabs: Keseluruhan, Per Guru, Per Kelas */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-xs font-semibold">
                  {(
                    [
                      { id: 'keseluruhan', label: 'Jadwal Keseluruhan', icon: LayoutGrid },
                      { id: 'per_guru', label: 'Jadwal Per Guru', icon: Users },
                      { id: 'per_kelas', label: 'Jadwal Per Kelas', icon: GraduationCap },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setReviewTab(t.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 cursor-pointer transition-colors ${
                          reviewTab === t.id
                            ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                {reviewTab === 'keseluruhan' && (
                  <button
                    type="button"
                    onClick={addManualSlot}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Tambah Baris
                  </button>
                )}

                {reviewTab === 'per_guru' && detectedTeachers.length > 0 && (
                  <select
                    value={selectedTeacherFilter}
                    onChange={(e) => setSelectedTeacherFilter(e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <option value="ALL">Semua Guru ({detectedTeachers.length})</option>
                    {detectedTeachers.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                )}

                {reviewTab === 'per_kelas' && detectedClasses.length > 0 && (
                  <select
                    value={selectedClassFilter}
                    onChange={(e) => setSelectedClassFilter(e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <option value="ALL">Semua Kelas ({detectedClasses.length})</option>
                    {detectedClasses.map((c) => (
                      <option key={c} value={c}>
                        Kelas {c}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {reviewTab === 'keseluruhan' && (
                <div className="max-h-[360px] overflow-auto rounded-xl border border-slate-200 dark:border-slate-700">
                  <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="px-2 py-2">Hari</th>
                        <th className="px-2 py-2">Label Jam</th>
                        <th className="px-2 py-2">Mulai</th>
                        <th className="px-2 py-2">Selesai</th>
                        <th className="px-2 py-2">Mata Pelajaran</th>
                        <th className="px-2 py-2">Kelas</th>
                        <th className="px-2 py-2">Guru Pengampu</th>
                        <th className="px-2 py-2">Ruang</th>
                        <th className="w-14 px-2 py-2 text-center">JP</th>
                        <th className="w-10 px-2 py-2" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                      {sortedSlots.map((slot) => (
                        <tr key={slot.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-2 py-1.5">
                            <select
                              value={slot.dayOfWeek}
                              onChange={(e) =>
                                updateSlotField(slot.id, { dayOfWeek: Number(e.target.value) })
                              }
                              className="w-24 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1.5 py-1 text-xs"
                            >
                              {WEEKDAYS.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              value={slot.periodLabel}
                              onChange={(e) =>
                                updateSlotField(slot.id, { periodLabel: e.target.value })
                              }
                              className="w-24 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1.5 py-1 text-xs"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              value={slot.startTime}
                              onChange={(e) =>
                                updateSlotField(slot.id, { startTime: e.target.value })
                              }
                              className="w-16 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1.5 py-1 text-xs tabular-nums"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              value={slot.endTime}
                              onChange={(e) =>
                                updateSlotField(slot.id, { endTime: e.target.value })
                              }
                              className="w-16 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1.5 py-1 text-xs tabular-nums"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              value={slot.subject}
                              onChange={(e) =>
                                updateSlotField(slot.id, { subject: e.target.value })
                              }
                              className="w-36 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1.5 py-1 text-xs font-medium"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              value={slot.className}
                              onChange={(e) =>
                                updateSlotField(slot.id, { className: e.target.value })
                              }
                              className="w-20 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1.5 py-1 text-xs"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              value={slot.teacherName || ''}
                              onChange={(e) =>
                                updateSlotField(slot.id, { teacherName: e.target.value })
                              }
                              className="w-40 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1.5 py-1 text-xs"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              value={slot.room || ''}
                              onChange={(e) => updateSlotField(slot.id, { room: e.target.value })}
                              className="w-20 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1.5 py-1 text-xs"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            <input
                              type="number"
                              min={1}
                              max={12}
                              value={slot.jp}
                              onChange={(e) =>
                                updateSlotField(slot.id, { jp: Number(e.target.value) || 1 })
                              }
                              className="w-12 rounded border border-slate-200 dark:border-slate-700 bg-transparent px-1 py-1 text-center text-xs"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            <button
                              type="button"
                              onClick={() => removeSlot(slot.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              aria-label="Hapus baris"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {reviewTab === 'per_guru' && renderPreviewGroupCards(teacherGroups, 'teacher')}
              {reviewTab === 'per_kelas' && renderPreviewGroupCards(classGroups, 'class')}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating || isSaving}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
          >
            Batal
          </button>

          {step === 'prompt' ? (
            <button
              type="button"
              onClick={runPromptGeneration}
              disabled={isGenerating}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-5 py-2.5 text-xs font-semibold text-white shadow-xs disabled:opacity-60 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Menyusun Jadwal ({elapsedSeconds}d)...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Susun Jadwal dengan AI
                </>
              )}
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleCommit(false)}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-4 w-4" />
                Simpan sebagai Draf
              </button>
              <button
                type="button"
                onClick={() => handleCommit(true)}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-xs disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-4 w-4" />
                Simpan &amp; Terbitkan ke Guru/BK
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
