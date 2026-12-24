import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Save,
  Download,
  Printer,
  AlertTriangle,
  RotateCcw,
  Info,
} from 'lucide-react';
import {
  createSafeId,
  type AdminDocStatus,
  type EffectiveWeekMonthOverride,
  type EffectiveWeekPlan,
  type SchoolCalendar,
  type Semester,
  type UserProfile,
} from '../../types/edulog';
import {
  ADMIN_STATUS_META,
  calculateEffectiveWeeksFromCalendar,
  INDO_DAYS,
  resolveSchoolId,
} from '../../utils/adminCalc';
import {
  escapeHtml,
  exportEffectiveWeeksExcel,
  printDocumentWithLetterhead,
} from '../../utils/adminExport';
import {
  DEFAULT_CALC_CONFIG,
  mapLegacyEventToExtracted,
  runDeterministicCalendarCalculation,
} from '../../utils/calendarAnalyzerEngine';

import { AutoSaveIndicator, type AutoSaveStatus } from '../AutoSaveIndicator';

interface MingguEfektifViewProps {
  user: UserProfile;
  calendars: SchoolCalendar[];
  plans: EffectiveWeekPlan[];
  defaultSubject: string;
  onSavePlan: (
    plan: EffectiveWeekPlan,
    summary: string,
    options?: { silent?: boolean; skipRevision?: boolean },
  ) => Promise<boolean | void>;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

export function MingguEfektifView({
  user,
  calendars,
  plans,
  defaultSubject,
  onSavePlan,
  notify,
}: MingguEfektifViewProps) {
  const schoolId = resolveSchoolId(user);
  const initialCalendar =
    calendars.find((c) => c.status === 'published') || calendars[0] || null;
  const [selectedSemester, setSelectedSemester] = useState<Semester>(
    initialCalendar?.semester || plans[0]?.semester || 'Ganjil',
  );
  const [selectedCalendarId, setSelectedCalendarId] = useState<string>(
    initialCalendar?.id || '',
  );

  const ganjilCalendars = useMemo(
    () =>
      [...calendars]
        .filter((c) => c.semester === 'Ganjil')
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'published' ? -1 : 1;
          return b.updatedAt.localeCompare(a.updatedAt);
        }),
    [calendars],
  );
  const genapCalendars = useMemo(
    () =>
      [...calendars]
        .filter((c) => c.semester === 'Genap')
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'published' ? -1 : 1;
          return b.updatedAt.localeCompare(a.updatedAt);
        }),
    [calendars],
  );

  const semesterCalendars = selectedSemester === 'Ganjil' ? ganjilCalendars : genapCalendars;
  const activeCalendar =
    semesterCalendars.find((c) => c.id === selectedCalendarId) ||
    semesterCalendars[0] ||
    null;

  const existingPlan = useMemo(() => {
    if (activeCalendar) {
      const exact = plans.find(
        (p) =>
          p.semester === activeCalendar.semester &&
          p.academicYear === activeCalendar.academicYear,
      );
      if (exact) return exact;
    }
    return plans.find((p) => p.semester === selectedSemester) || null;
  }, [plans, activeCalendar, selectedSemester]);

  const activeSemesterLabel: Semester = activeCalendar?.semester || selectedSemester;
  const activeAcademicYear =
    activeCalendar?.academicYear || existingPlan?.academicYear || '2026/2027';

  const [subject, setSubject] = useState(existingPlan?.subject || defaultSubject || 'Matematika');
  const [gradeLevel, setGradeLevel] = useState(existingPlan?.gradeLevel || 'VIII');
  const [jpPerWeek, setJpPerWeek] = useState(existingPlan?.jpPerWeek ?? 4);
  const [meetingsPerWeek, setMeetingsPerWeek] = useState(existingPlan?.meetingsPerWeek ?? 2);
  const [schoolDays, setSchoolDays] = useState<number[]>(
    existingPlan?.schoolDays || activeCalendar?.schoolDays || [1, 2, 3, 4, 5],
  );
  const [overrides, setOverrides] = useState<EffectiveWeekMonthOverride[]>(
    existingPlan?.monthOverrides || [],
  );
  const [status, setStatus] = useState<AdminDocStatus>(existingPlan?.status || 'draft');
  const [notes, setNotes] = useState(existingPlan?.notes || '');
  const [showExplain, setShowExplain] = useState(false);
  const [saveStatus, setSaveStatus] = useState<AutoSaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(existingPlan?.updatedAt || null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedSigRef = useRef<string>('');
  const readyRef = useRef(false);

  const formSignature = useMemo(
    () =>
      JSON.stringify({
        subject: subject.trim(),
        gradeLevel: gradeLevel.trim(),
        jpPerWeek,
        meetingsPerWeek,
        schoolDays: [...schoolDays].sort((a, b) => a - b),
        overrides,
        status,
        notes: notes.trim(),
      }),
    [subject, gradeLevel, jpPerWeek, meetingsPerWeek, schoolDays, overrides, status, notes],
  );

  const handleSelectSemester = (sem: Semester) => {
    setSelectedSemester(sem);
    const list = sem === 'Ganjil' ? ganjilCalendars : genapCalendars;
    setSelectedCalendarId(list[0]?.id || '');
  };

  useEffect(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (existingPlan) {
      const nextDays = [...existingPlan.schoolDays].sort((a, b) => a - b);
      setSubject(existingPlan.subject);
      setGradeLevel(existingPlan.gradeLevel || 'VIII');
      setJpPerWeek(existingPlan.jpPerWeek);
      setMeetingsPerWeek(existingPlan.meetingsPerWeek);
      setSchoolDays(existingPlan.schoolDays);
      setOverrides(existingPlan.monthOverrides);
      setStatus(existingPlan.status);
      setNotes(existingPlan.notes || '');
      setLastSavedAt(existingPlan.updatedAt || null);
      lastSavedSigRef.current = JSON.stringify({
        subject: existingPlan.subject.trim(),
        gradeLevel: (existingPlan.gradeLevel || 'VIII').trim(),
        jpPerWeek: existingPlan.jpPerWeek,
        meetingsPerWeek: existingPlan.meetingsPerWeek,
        schoolDays: nextDays,
        overrides: existingPlan.monthOverrides,
        status: existingPlan.status,
        notes: (existingPlan.notes || '').trim(),
      });
    } else {
      const nextDays = [...(activeCalendar?.schoolDays || [1, 2, 3, 4, 5])].sort((a, b) => a - b);
      setSchoolDays(nextDays);
      setOverrides([]);
      setStatus('draft');
      setNotes('');
      setLastSavedAt(null);
      lastSavedSigRef.current = JSON.stringify({
        subject: subject.trim(),
        gradeLevel: gradeLevel.trim(),
        jpPerWeek,
        meetingsPerWeek,
        schoolDays: nextDays,
        overrides: [],
        status: 'draft',
        notes: '',
      });
    }
    setSaveStatus('idle');
    readyRef.current = true;
  }, [selectedSemester, existingPlan?.id, activeCalendar?.id]);

  const calc = useMemo(
    () =>
      calculateEffectiveWeeksFromCalendar(
        activeCalendar,
        overrides,
        jpPerWeek,
        meetingsPerWeek,
        schoolDays,
      ),
    [activeCalendar, overrides, jpPerWeek, meetingsPerWeek, schoolDays],
  );

  const deterministicSummary = useMemo(() => {
    if (!activeCalendar) return null;
    if (!activeCalendar.calcConfig && !activeCalendar.approvedByName) return null;
    const cfg = activeCalendar.calcConfig || {
      ...DEFAULT_CALC_CONFIG,
      schoolDays: activeCalendar.schoolDays,
    };
    return runDeterministicCalendarCalculation(
      activeCalendar.startDate,
      activeCalendar.endDate,
      activeCalendar.events.map((e) => mapLegacyEventToExtracted(e, activeCalendar.semester)),
      cfg,
    );
  }, [activeCalendar]);

  // Recap across saved semester plans for annual summary
  const annualSummary = useMemo(() => {
    const ganjil = plans.filter((p) => p.semester === 'Ganjil');
    const genap = plans.filter((p) => p.semester === 'Genap');
    return { ganjilCount: ganjil.length, genapCount: genap.length };
  }, [plans]);

  const isCalendarOutdated =
    Boolean(existingPlan) &&
    Boolean(activeCalendar) &&
    existingPlan!.calendarVersion < activeCalendar!.version;

  const updateOverride = (
    monthKey: string,
    patch: Partial<EffectiveWeekMonthOverride>,
  ) => {
    setOverrides((prev) => {
      const idx = prev.findIndex((o) => o.monthKey === monthKey);
      if (idx >= 0) {
        return prev.map((o, i) => (i === idx ? { ...o, ...patch } : o));
      }
      return [...prev, { monthKey, ...patch }];
    });
  };

  const resetMonthOverride = (monthKey: string) => {
    setOverrides((prev) => prev.filter((o) => o.monthKey !== monthKey));
  };

  const buildPlanPayload = useCallback((): EffectiveWeekPlan => {
    const now = new Date().toISOString();
    return existingPlan
      ? {
          ...existingPlan,
          calendarId: activeCalendar?.id,
          calendarVersion: activeCalendar?.version ?? existingPlan.calendarVersion,
          academicYear: activeAcademicYear,
          semester: activeSemesterLabel,
          subject: subject.trim(),
          gradeLevel: gradeLevel.trim(),
          jpPerWeek: Math.max(0, Math.min(40, jpPerWeek)),
          meetingsPerWeek: Math.max(0, Math.min(20, meetingsPerWeek)),
          schoolDays: [...schoolDays].sort((a, b) => a - b),
          monthOverrides: overrides,
          status,
          notes: notes.trim().slice(0, 1000),
          updatedAt: now,
        }
      : {
          id: createSafeId('rme'),
          ownerId: user.uid,
          schoolId,
          calendarId: activeCalendar?.id,
          calendarVersion: activeCalendar?.version ?? 0,
          academicYear: activeAcademicYear,
          semester: activeSemesterLabel,
          subject: subject.trim(),
          gradeLevel: gradeLevel.trim(),
          jpPerWeek: Math.max(0, Math.min(40, jpPerWeek)),
          meetingsPerWeek: Math.max(0, Math.min(20, meetingsPerWeek)),
          schoolDays: [...schoolDays].sort((a, b) => a - b),
          monthOverrides: overrides,
          status,
          notes: notes.trim().slice(0, 1000),
          createdAt: now,
          updatedAt: now,
        };
  }, [
    activeAcademicYear,
    activeCalendar,
    activeSemesterLabel,
    existingPlan,
    gradeLevel,
    jpPerWeek,
    meetingsPerWeek,
    notes,
    overrides,
    schoolDays,
    schoolId,
    status,
    subject,
    user.uid,
  ]);

  const handleSave = async () => {
    if (!subject.trim()) {
      notify('warning', 'Mata pelajaran wajib diisi.');
      return;
    }
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setSaveStatus('saving');
    const payload = buildPlanPayload();
    const res = await onSavePlan(
      payload,
      `Menyimpan Rincian Minggu Efektif ${payload.subject} Semester ${payload.semester} (kalender v${payload.calendarVersion})`,
    );
    if (res !== false) {
      lastSavedSigRef.current = formSignature;
      setLastSavedAt(payload.updatedAt);
      setSaveStatus('saved');
    } else {
      setSaveStatus('error');
    }
  };

  useEffect(() => {
    if (!readyRef.current || !subject.trim()) return;
    if (formSignature === lastSavedSigRef.current) return;
    setSaveStatus('pending');
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void (async () => {
        setSaveStatus('saving');
        const payload = buildPlanPayload();
        const res = await onSavePlan(
          payload,
          `Simpan otomatis Rincian Minggu Efektif ${payload.subject}`,
          { silent: true, skipRevision: true },
        );
        if (res !== false) {
          lastSavedSigRef.current = formSignature;
          setLastSavedAt(payload.updatedAt);
          setSaveStatus('saved');
        } else {
          setSaveStatus('error');
        }
      })();
    }, 1200);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [formSignature, buildPlanPayload, onSavePlan, subject]);

  // Flush any unsaved pending change when navigating away / unmounting
  const pendingFlushRef = useRef<{ sig: string; flush: () => void } | null>(null);
  useEffect(() => {
    pendingFlushRef.current =
      readyRef.current && subject.trim() && formSignature !== lastSavedSigRef.current
        ? {
            sig: formSignature,
            flush: () => {
              const payload = buildPlanPayload();
              void onSavePlan(
                payload,
                `Simpan otomatis Rincian Minggu Efektif ${payload.subject}`,
                { silent: true, skipRevision: true },
              );
            },
          }
        : null;
  }, [formSignature, buildPlanPayload, onSavePlan, subject]);
  useEffect(
    () => () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (pendingFlushRef.current && pendingFlushRef.current.sig !== lastSavedSigRef.current) {
        pendingFlushRef.current.flush();
      }
    },
    [],
  );

  const handlePrint = () => {
    const bodyRows = calc.rows
      .map(
        (r, i) => `<tr>
          <td class="text-center">${i + 1}</td>
          <td>${escapeHtml(r.monthLabel)}</td>
          <td class="text-center">${r.calendarWeeks}</td>
          <td class="text-center">${r.ineffectiveWeeks}</td>
          <td class="text-center"><strong>${r.effectiveWeeks}</strong></td>
          <td class="text-center">${r.effectiveDays}</td>
          <td class="text-center">${r.jp}</td>
          <td>${escapeHtml(r.note)}</td>
        </tr>`,
      )
      .join('');
    printDocumentWithLetterhead({
      user,
      title: `RINCIAN MINGGU EFEKTIF SEMESTER ${activeSemesterLabel.toUpperCase()}`,
      subtitle: `Mapel: ${subject} · Kelas/Tingkat: ${gradeLevel} · TA ${activeAcademicYear} · Semester ${activeSemesterLabel} · ${jpPerWeek} JP/Minggu`,
      bodyHtml: `<table>
        <thead>
          <tr>
            <th style="width:5%">No</th>
            <th style="width:17%">Bulan</th>
            <th style="width:10%">Minggu Kalender</th>
            <th style="width:12%">Minggu Tidak Efektif</th>
            <th style="width:10%">Minggu Efektif</th>
            <th style="width:10%">Hari Efektif</th>
            <th style="width:10%">Jam Pelajaran</th>
            <th>Keterangan</th>
          </tr>
        </thead>
        <tbody>
          ${bodyRows}
          <tr style="background:#e2e8f0;font-weight:bold">
            <td colspan="2" class="text-center">JUMLAH SEMESTER</td>
            <td class="text-center">${calc.totalCalendarWeeks}</td>
            <td class="text-center">${calc.totalIneffectiveWeeks}</td>
            <td class="text-center">${calc.totalEffectiveWeeks}</td>
            <td class="text-center">${calc.totalEffectiveDays}</td>
            <td class="text-center">${calc.totalJp}</td>
            <td>${calc.totalMeetings} estimasi pertemuan (Kalender v${activeCalendar?.version ?? '-'})</td>
          </tr>
        </tbody>
      </table>
      ${notes ? `<p style="font-size:10pt"><strong>Catatan:</strong> ${escapeHtml(notes)}</p>` : ''}`,
    });
  };

  return (
    <div className="space-y-5">
      {isCalendarOutdated && (
        <div className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 flex items-start gap-3 text-xs text-rose-800 dark:text-rose-200">
          <AlertTriangle className="w-5 h-5 shrink-0 text-rose-600 dark:text-rose-400" />
          <div>
            <strong>Kalender Sekolah Diperbarui (v{activeCalendar?.version}).</strong>{' '}
            Dokumen ini tersimpan berdasarkan kalender versi {existingPlan?.calendarVersion}. Periksa kembali koreksi manual Anda lalu klik Simpan untuk memperbarui acuan versi.
          </div>
        </div>
      )}

      {deterministicSummary && activeCalendar && (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
          <div className="space-y-1 text-emerald-900 dark:text-emerald-200">
            <div className="font-bold">
              Ringkasan Kalender Resmi Sekolah (v{activeCalendar.version})
              {activeCalendar.approvedByName ? ` · Disahkan oleh ${activeCalendar.approvedByName}` : ''}
            </div>
            <div className="text-[11px] flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
              <span><strong>{deterministicSummary.effectiveWeeks}</strong> mg efektif</span>
              <span><strong>{deterministicSummary.partialWeeks}</strong> mg parsial</span>
              <span><strong>{deterministicSummary.totalEffectiveDays}</strong> hari efektif</span>
              <span><strong>{deterministicSummary.totalEffectiveJp} JP</strong> total sekolah</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSchoolDays(
                activeCalendar.calcConfig?.schoolDays || activeCalendar.schoolDays,
              );
              notify(
                'info',
                'Hari belajar disinkronkan dengan kalender resmi. Koreksi manual bulanan tetap dipertahankan.',
              );
            }}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            Sinkron Hari Belajar Resmi
          </button>
        </div>
      )}

      {/* Configuration Panel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
              <Calculator className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              Rincian Minggu Efektif
              <AutoSaveIndicator status={saveStatus} lastSavedAt={lastSavedAt} />
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dihitung otomatis dari Kalender Pendidikan{' '}
              {activeCalendar
                ? `(${activeCalendar.academicYear} · Semester ${activeCalendar.semester} · v${activeCalendar.version})`
                : `(belum ada kalender Semester ${selectedSemester})`}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowExplain((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
            >
              <Info className="w-3.5 h-3.5" /> Dasar Hitung
            </button>
            <button
              onClick={() =>
                exportEffectiveWeeksExcel({
                  schoolName: user.schoolName,
                  teacherName: user.fullName,
                  subject,
                  academicYear: activeAcademicYear,
                  semester: activeSemesterLabel,
                  jpPerWeek,
                  calc,
                })
              }
              disabled={calc.rows.length === 0}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" /> Excel
            </button>
            <button
              onClick={handlePrint}
              disabled={calc.rows.length === 0}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" /> Cetak / PDF
            </button>
            <button
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" /> Simpan Rincian
            </button>
          </div>
        </div>

        {/* Semester Switcher */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mr-1">
              Pilih Semester:
            </span>
            {([
              { sem: 'Ganjil' as Semester, count: ganjilCalendars.length },
              { sem: 'Genap' as Semester, count: genapCalendars.length },
            ]).map(({ sem, count }) => {
              const active = selectedSemester === sem;
              return (
                <button
                  key={sem}
                  type="button"
                  onClick={() => handleSelectSemester(sem)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>Semester {sem}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                      active
                        ? 'bg-white/20 text-white'
                        : count > 0
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-200/80 text-slate-500 dark:bg-slate-700 dark:text-slate-400'
                    }`}
                  >
                    {count > 0 ? `${count} kalender` : 'Kosong'}
                  </span>
                </button>
              );
            })}
          </div>

          {semesterCalendars.length > 1 && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[11px] font-semibold text-slate-500">Tahun Ajaran:</span>
              <select
                value={activeCalendar?.id || ''}
                onChange={(e) => setSelectedCalendarId(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
              >
                {semesterCalendars.map((c) => (
                  <option key={c.id} value={c.id}>
                    TA {c.academicYear} · {c.status === 'published' ? 'Resmi' : 'Draf'} (v{c.version})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {showExplain && (
          <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/60 p-3.5 text-xs text-indigo-900 dark:text-indigo-200 leading-relaxed">
            <strong>Metode Perhitungan:</strong> Sistem menelusuri setiap tanggal dalam rentang semester kalender resmi berdasarkan <strong>hari belajar sekolah</strong> yang dipilih. Satu hari libur tidak otomatis menjadikan satu minggu penuh tidak efektif — sebuah minggu dihitung tidak efektif apabila <strong>≥ 60%</strong> hari belajarnya terhalang agenda yang ditandai tidak efektif. Guru tetap dapat mengoreksi angka tiap bulan secara manual di tabel bawah.
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2">
          <div className="col-span-2 sm:col-span-1 lg:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Mata Pelajaran</label>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Kelas / Tingkat</label>
            <input value={gradeLevel} onChange={(e) => setGradeLevel(e.target.value)} placeholder="VIII" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">JP / Minggu</label>
            <input type="number" min={0} max={40} value={jpPerWeek} onChange={(e) => setJpPerWeek(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-mono" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Pertemuan / Minggu</label>
            <input type="number" min={0} max={20} value={meetingsPerWeek} onChange={(e) => setMeetingsPerWeek(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-mono" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Status Dokumen</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as AdminDocStatus)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm">
              {(['draft', 'review', 'final', 'needs_update'] as AdminDocStatus[]).map((s) => (
                <option key={s} value={s}>{ADMIN_STATUS_META[s].label}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[11px] font-semibold text-slate-500">Hari Belajar:</span>
          {INDO_DAYS.slice(0, 6).map((day) => {
            const on = schoolDays.includes(day.id);
            return (
              <button
                key={day.id}
                type="button"
                onClick={() =>
                  setSchoolDays((prev) =>
                    prev.includes(day.id)
                      ? prev.length > 1
                        ? prev.filter((d) => d !== day.id)
                        : prev
                      : [...prev, day.id],
                  )
                }
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                  on
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500'
                }`}
              >
                {day.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Recap Metrics Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500">Minggu Efektif</div>
          <div className="font-mono text-2xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
            {calc.totalEffectiveWeeks}
          </div>
          <div className="text-[11px] text-slate-400">dari {calc.totalCalendarWeeks} minggu kalender</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500">Hari Efektif</div>
          <div className="font-mono text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {calc.totalEffectiveDays}
          </div>
          <div className="text-[11px] text-slate-400">{calc.holidayCountInRange} libur · {calc.assessmentEventCount} asesmen/ujian</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500">Total Jam Pelajaran</div>
          <div className="font-mono text-2xl font-extrabold text-sky-600 dark:text-sky-400 tabular-nums">
            {calc.totalJp} JP
          </div>
          <div className="text-[11px] text-slate-400">{calc.totalMeetings} estimasi pertemuan</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500">Rekap Tahunan Tersimpan</div>
          <div className="font-mono text-lg font-extrabold text-slate-900 dark:text-white mt-1">
            Ganjil: {annualSummary.ganjilCount} · Genap: {annualSummary.genapCount}
          </div>
          <div className="text-[11px] text-slate-400">Acuan kalender v{activeCalendar?.version ?? '-'}</div>
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold text-slate-600 dark:text-slate-300">
              <tr>
                <th className="py-3 px-3 text-center w-10">No</th>
                <th className="py-3 px-3 text-left min-w-[130px]">Bulan</th>
                <th className="py-3 px-2 text-center">Minggu Kalender</th>
                <th className="py-3 px-2 text-center">Minggu Tidak Efektif</th>
                <th className="py-3 px-2 text-center">Minggu Efektif</th>
                <th className="py-3 px-2 text-center">Hari Efektif</th>
                <th className="py-3 px-2 text-center">Jam Pelajaran</th>
                <th className="py-3 px-3 text-left min-w-[220px]">Keterangan & Koreksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
              {calc.rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    Belum ada kalender pendidikan untuk <strong>Semester {selectedSemester}</strong>. Buat atau terbitkan kalender Semester {selectedSemester} terlebih dahulu di modul Kalender Pendidikan, atau pilih semester lainnya di atas.
                  </td>
                </tr>
              ) : (
                calc.rows.map((r, idx) => (
                  <tr key={r.monthKey} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 px-3 text-center font-mono text-slate-500">{idx + 1}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{r.monthLabel}</div>
                      {r.isManualOverride && (
                        <button
                          type="button"
                          onClick={() => resetMonthOverride(r.monthKey)}
                          className="inline-flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400 hover:underline cursor-pointer mt-0.5"
                        >
                          <RotateCcw className="w-2.5 h-2.5" /> Reset ke otomatis
                        </button>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono">{r.calendarWeeks}</td>
                    <td className="py-2.5 px-2 text-center">
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={r.calendarWeeks}
                        value={r.ineffectiveWeeks}
                        onChange={(e) =>
                          updateOverride(r.monthKey, {
                            manualIneffectiveWeeks: e.target.value === '' ? null : Number(e.target.value),
                            manualEffectiveWeeks: null,
                          })
                        }
                        className="w-16 px-2 py-1 text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                        title={`Otomatis: ${r.autoIneffectiveWeeks}`}
                      />
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={r.calendarWeeks}
                        value={r.effectiveWeeks}
                        onChange={(e) =>
                          updateOverride(r.monthKey, {
                            manualEffectiveWeeks: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        className="w-16 px-2 py-1 text-center rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/30 font-mono font-bold text-indigo-700 dark:text-indigo-300"
                        title={`Otomatis: ${r.autoEffectiveWeeks}`}
                      />
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono">{r.effectiveDays}</td>
                    <td className="py-2.5 px-2 text-center font-mono font-bold">{r.jp}</td>
                    <td className="py-2.5 px-3">
                      <input
                        value={r.note}
                        onChange={(e) => updateOverride(r.monthKey, { note: e.target.value })}
                        className="w-full px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                        title={r.autoExplanation}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {calc.rows.length > 0 && (
              <tfoot className="bg-slate-100 dark:bg-slate-800 font-bold text-slate-900 dark:text-white tabular-nums">
                <tr>
                  <td colSpan={2} className="py-3 px-3 text-center">JUMLAH SEMESTER</td>
                  <td className="py-3 px-2 text-center font-mono">{calc.totalCalendarWeeks}</td>
                  <td className="py-3 px-2 text-center font-mono">{calc.totalIneffectiveWeeks}</td>
                  <td className="py-3 px-2 text-center font-mono text-indigo-700 dark:text-indigo-300">{calc.totalEffectiveWeeks}</td>
                  <td className="py-3 px-2 text-center font-mono">{calc.totalEffectiveDays}</td>
                  <td className="py-3 px-2 text-center font-mono">{calc.totalJp}</td>
                  <td className="py-3 px-3 text-xs font-normal text-slate-600 dark:text-slate-300">
                    {calc.totalMeetings} estimasi pertemuan
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* General Notes */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
        <label className="block text-xs font-semibold mb-1.5">Catatan Tambahan Dokumen</label>
        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Catatan distribusi waktu, jam cadangan pengayaan/remedial, dsb."
          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
        />
      </div>
    </div>
  );
}
