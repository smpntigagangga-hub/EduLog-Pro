import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Printer,
  SlidersHorizontal,
  Info,
  Calendar as CalendarIcon,
} from 'lucide-react';
import {
  formatDateIndo,
  type CalendarAnalysisRecord,
  type CalendarCalculationConfig,
  type SchoolCalendar,
  type UserProfile,
} from '../../types/edulog';
import {
  DEFAULT_CALC_CONFIG,
  DETAIL_CATEGORY_META,
  mapLegacyEventToExtracted,
  runDeterministicCalendarCalculation,
  type AnalyzedDayEntry,
  type WeekEffectiveStatus,
} from '../../utils/calendarAnalyzerEngine';
import { formatMonthKeyIndo, INDO_DAYS } from '../../utils/adminCalc';
import {
  exportCalendarAnalysisExcel,
  printCalendarAnalysisWithLetterhead,
} from '../../utils/adminExport';

interface CalendarAnalysisDashboardProps {
  user: UserProfile;
  calendar: SchoolCalendar | null;
  analysis?: CalendarAnalysisRecord | null;
  allCalendars: SchoolCalendar[];
  calcConfig: CalendarCalculationConfig;
  onChangeConfig?: (next: CalendarCalculationConfig) => void;
  onViewSource?: () => void;
}

const PRE_APPROVAL_WARNING =
  'Kalender Pendidikan belum disahkan oleh Admin. Data ini masih berupa hasil analisis dan belum dapat digunakan sebagai acuan resmi sekolah.';

const WEEK_STATUS_META: Record<
  WeekEffectiveStatus,
  { label: string; badgeClass: string }
> = {
  effective: {
    label: 'Efektif',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900',
  },
  partial: {
    label: 'Efektif Sebagian',
    badgeClass:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900',
  },
  ineffective: {
    label: 'Tidak Efektif',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900',
  },
  needs_verification: {
    label: 'Perlu Verifikasi',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-900',
  },
};

function getDayCellClasses(day: AnalyzedDayEntry): string {
  if (!day.isSchoolDay) {
    if (day.weekendHolidayFlagged) {
      return 'bg-rose-50/80 text-rose-500 border-rose-200 border-dashed dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-900';
    }
    return 'bg-slate-100/80 text-slate-400 border-slate-200/70 dark:bg-slate-800/50 dark:text-slate-500 dark:border-slate-700/60';
  }
  switch (day.classification) {
    case 'holiday':
      return 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/70 dark:text-rose-200 dark:border-rose-800';
    case 'assessment':
      return 'bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/70 dark:text-violet-200 dark:border-violet-800';
    case 'report_card':
      return 'bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-950/70 dark:text-teal-200 dark:border-teal-800';
    case 'special_activity':
      return 'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/70 dark:text-sky-200 dark:border-sky-800';
    case 'partial':
      return 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-800';
    case 'needs_verification':
      return 'bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/70 dark:text-indigo-200 dark:border-indigo-800';
    default:
      return 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-900/70';
  }
}

export function CalendarAnalysisDashboard({
  user,
  calendar,
  analysis,
  allCalendars,
  calcConfig,
  onChangeConfig,
  onViewSource,
}: CalendarAnalysisDashboardProps) {
  const isAdmin = user.role === 'admin';
  const [exportScope, setExportScope] = useState<'semester' | 'annual'>('semester');
  const [showConfigPanel, setShowConfigPanel] = useState(false);

  const effectiveConfig: CalendarCalculationConfig = useMemo(
    () => ({
      ...DEFAULT_CALC_CONFIG,
      ...calcConfig,
      jpPerDay: { ...DEFAULT_CALC_CONFIG.jpPerDay, ...(calcConfig?.jpPerDay || {}) },
      schoolDays:
        calcConfig?.schoolDays && calcConfig.schoolDays.length > 0
          ? calcConfig.schoolDays
          : calendar?.schoolDays || DEFAULT_CALC_CONFIG.schoolDays,
    }),
    [calcConfig, calendar?.schoolDays],
  );

  const isApprovedOfficial = Boolean(
    calendar && calendar.status === 'published' && (calendar.approvalStatus === 'approved' || !analysis),
  );

  const sourceEvents = useMemo(() => {
    if (calendar) {
      return calendar.events.map((e) => mapLegacyEventToExtracted(e, calendar.semester));
    }
    if (analysis) return analysis.extractedEvents;
    return [];
  }, [calendar, analysis]);

  const startDate =
    calendar?.startDate ||
    analysis?.semesterSpans?.[0]?.startDate ||
    analysis?.schoolYearStart ||
    '';
  const endDate =
    calendar?.endDate ||
    analysis?.semesterSpans?.[0]?.endDate ||
    analysis?.schoolYearEnd ||
    '';
  const academicYear = calendar?.academicYear || analysis?.academicYear || '-';
  const semesterLabel = calendar?.semester || analysis?.semesterScope || 'Ganjil';
  const version = calendar?.version ?? analysis?.version ?? 1;
  const approvedByName = calendar?.approvedByName || analysis?.approvedByName;
  const approvedAt = calendar?.approvedAt || analysis?.approvedAt;

  const calc = useMemo(
    () => runDeterministicCalendarCalculation(startDate, endDate, sourceEvents, effectiveConfig),
    [startDate, endDate, sourceEvents, effectiveConfig],
  );

  // Annual recap pairing Ganjil + Genap in same academic year
  const annualRecap = useMemo(() => {
    const sameYear = allCalendars.filter((c) => c.academicYear === academicYear);
    const ganjilCal =
      sameYear.find((c) => c.semester === 'Ganjil' && c.status === 'published') ||
      sameYear.find((c) => c.semester === 'Ganjil') ||
      null;
    const genapCal =
      sameYear.find((c) => c.semester === 'Genap' && c.status === 'published') ||
      sameYear.find((c) => c.semester === 'Genap') ||
      null;

    const calcSem = (cal: SchoolCalendar | null) => {
      if (!cal) return null;
      return runDeterministicCalendarCalculation(
        cal.startDate,
        cal.endDate,
        cal.events.map((e) => mapLegacyEventToExtracted(e, cal.semester)),
        cal.calcConfig || { ...effectiveConfig, schoolDays: cal.schoolDays },
      );
    };

    const ganjilCalc = calcSem(ganjilCal);
    const genapCalc = calcSem(genapCal);

    // Combined annual calculation if both spans exist
    let annualCalc = calc;
    if (ganjilCal && genapCal) {
      const combinedStart =
        ganjilCal.startDate <= genapCal.startDate ? ganjilCal.startDate : genapCal.startDate;
      const combinedEnd =
        ganjilCal.endDate >= genapCal.endDate ? ganjilCal.endDate : genapCal.endDate;
      const combinedEvents = [
        ...ganjilCal.events.map((e) => mapLegacyEventToExtracted(e, 'Ganjil')),
        ...genapCal.events.map((e) => mapLegacyEventToExtracted(e, 'Genap')),
      ];
      annualCalc = runDeterministicCalendarCalculation(
        combinedStart,
        combinedEnd,
        combinedEvents,
        effectiveConfig,
      );
    }

    return { ganjilCal, genapCal, ganjilCalc, genapCalc, annualCalc };
  }, [allCalendars, academicYear, calc, effectiveConfig]);

  // Group analyzed days into months for the color-coded calendar grid
  const monthGrids = useMemo(() => {
    const map = new Map<string, AnalyzedDayEntry[]>();
    calc.days.forEach((d) => {
      const arr = map.get(d.monthKey) || [];
      arr.push(d);
      map.set(d.monthKey, arr);
    });
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [calc.days]);

  const handleExportExcel = async () => {
    const targetCalc = exportScope === 'annual' ? annualRecap.annualCalc : calc;
    const scopeLabel = exportScope === 'annual' ? 'Tahunan (Ganjil + Genap)' : semesterLabel;
    await exportCalendarAnalysisExcel({
      schoolName: user.schoolName,
      academicYear,
      semesterLabel: scopeLabel,
      version,
      approvedByName: isApprovedOfficial ? approvedByName : undefined,
      approvedAt: isApprovedOfficial ? approvedAt : undefined,
      calc: targetCalc,
    });
  };

  const handlePrint = () => {
    const targetCalc = exportScope === 'annual' ? annualRecap.annualCalc : calc;
    const scopeLabel = exportScope === 'annual' ? 'Tahunan (Ganjil + Genap)' : semesterLabel;
    printCalendarAnalysisWithLetterhead({
      user,
      title: `ANALISIS & RINCIAN MINGGU EFEKTIF (${scopeLabel.toUpperCase()})`,
      academicYear,
      semesterLabel: scopeLabel,
      version,
      approvedByName: isApprovedOfficial ? approvedByName : undefined,
      approvedAt: isApprovedOfficial ? approvedAt : undefined,
      calc: targetCalc,
    });
  };

  if (!calendar && !analysis) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center space-y-2">
        <CalendarIcon className="w-8 h-8 mx-auto text-slate-400" />
        <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
          Belum ada data analisis kalender untuk ditampilkan.
        </div>
        <p className="text-xs text-slate-500">
          {isAdmin
            ? 'Unggah dokumen Kalender Pendidikan melalui tombol "AI Calendar Analyzer" atau buat kalender manual.'
            : 'Menunggu Admin Sekolah menerbitkan dan mengesahkan Kalender Pendidikan resmi.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Official Approval / Pre-Approval Warning Banner */}
      {isApprovedOfficial ? (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/90 dark:bg-emerald-950/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold">
                Kalender Pendidikan Resmi — Disahkan (v{version})
              </div>
              <div className="text-[11px] text-emerald-800/90 dark:text-emerald-300/90">
                {approvedByName
                  ? `Disahkan oleh ${approvedByName}${approvedAt ? ` pada ${formatDateIndo(approvedAt.slice(0, 10))}` : ''}.`
                  : 'Diterbitkan sebagai acuan resmi sekolah.'}
                {calendar?.sourceFileName ? ` · Dokumen sumber: ${calendar.sourceFileName}` : ''}
              </div>
            </div>
          </div>
          {onViewSource && (
            <button
              type="button"
              onClick={onViewSource}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 text-xs font-semibold cursor-pointer shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              Lihat Dokumen Sumber
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
            <div className="font-semibold leading-relaxed">{PRE_APPROVAL_WARNING}</div>
          </div>
          {onViewSource && (
            <button
              type="button"
              onClick={onViewSource}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 text-xs font-semibold cursor-pointer shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              Buka Hasil Analisis
            </button>
          )}
        </div>
      )}

      {/* Action Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <span className="font-bold text-slate-900 dark:text-white">
            Perhitungan Deterministik (Hari &amp; Minggu Efektif + JP per Hari)
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {effectiveConfig.jpDurationMinutes} menit/JP
          </span>
          {calc.overlappingDatesCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300 text-[10px] font-semibold">
              <Info className="w-3 h-3" />
              {calc.overlappingDatesCount} tanggal tumpang tindih dideduplikasi
            </span>
          )}
          {calc.unreadableEventCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 text-[10px] font-semibold">
              <AlertTriangle className="w-3 h-3" />
              {calc.unreadableEventCount} agenda tanpa tanggal valid
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={exportScope}
            onChange={(e) => setExportScope(e.target.value as 'semester' | 'annual')}
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
            aria-label="Cakupan ekspor"
          >
            <option value="semester">Semester ({semesterLabel})</option>
            <option value="annual">Tahunan (Ganjil + Genap)</option>
          </select>
          {isAdmin && onChangeConfig && (
            <button
              type="button"
              onClick={() => setShowConfigPanel((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Parameter Hitung
            </button>
          )}
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={calc.weeks.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Excel
          </button>
          <button
            type="button"
            onClick={handlePrint}
            disabled={calc.weeks.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak / PDF
          </button>
        </div>
      </div>

      {/* Inline Admin Parameter Editor */}
      {isAdmin && onChangeConfig && showConfigPanel && (
        <div className="bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 text-xs">
          <div className="font-bold text-slate-800 dark:text-slate-100">
            Simulasi Parameter Perhitungan (Per Hari JP &amp; Kebijakan)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {INDO_DAYS.map((day) => {
              const active = effectiveConfig.schoolDays.includes(day.id);
              const val = effectiveConfig.jpPerDay[String(day.id)] ?? 0;
              return (
                <div
                  key={day.id}
                  className={`rounded-xl border p-2 space-y-1.5 ${
                    active
                      ? 'bg-white dark:bg-slate-900 border-indigo-200 dark:border-indigo-900'
                      : 'bg-slate-100/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 opacity-70'
                  }`}
                >
                  <label className="flex items-center gap-1.5 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() => {
                        const nextDays = active
                          ? effectiveConfig.schoolDays.length > 1
                            ? effectiveConfig.schoolDays.filter((x) => x !== day.id)
                            : effectiveConfig.schoolDays
                          : [...effectiveConfig.schoolDays, day.id].sort((a, b) => a - b);
                        onChangeConfig({ ...effectiveConfig, schoolDays: nextDays });
                      }}
                    />
                    {day.short}
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      max={16}
                      disabled={!active}
                      value={val}
                      onChange={(e) =>
                        onChangeConfig({
                          ...effectiveConfig,
                          jpPerDay: {
                            ...effectiveConfig.jpPerDay,
                            [String(day.id)]: Math.max(0, Math.min(16, Number(e.target.value) || 0)),
                          },
                        })
                      }
                      className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs"
                    />
                    <span className="text-[10px] text-slate-400">JP</span>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Durasi 1 JP (menit)
              </label>
              <input
                type="number"
                min={20}
                max={90}
                value={effectiveConfig.jpDurationMinutes}
                onChange={(e) =>
                  onChangeConfig({
                    ...effectiveConfig,
                    jpDurationMinutes: Math.max(20, Math.min(90, Number(e.target.value) || 40)),
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Libur di Akhir Pekan
              </label>
              <select
                value={effectiveConfig.weekendHolidayPolicy}
                onChange={(e) =>
                  onChangeConfig({
                    ...effectiveConfig,
                    weekendHolidayPolicy: e.target.value as 'ignore' | 'flag_only',
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="ignore">Abaikan (tidak mengurangi JP)</option>
                <option value="flag_only">Tandai di kalender saja</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Kebijakan Hari Parsial
              </label>
              <select
                value={effectiveConfig.partialDayPolicy}
                onChange={(e) =>
                  onChangeConfig({
                    ...effectiveConfig,
                    partialDayPolicy: e.target.value as CalendarCalculationConfig['partialDayPolicy'],
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="keep_full">Tetap hitung penuh</option>
                <option value="reduce_half">Kurangi 50% JP</option>
                <option value="custom_ratio">Sesuai rasio per agenda</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Kebijakan Minggu Parsial
              </label>
              <select
                value={effectiveConfig.partialWeekPolicy}
                onChange={(e) =>
                  onChangeConfig({
                    ...effectiveConfig,
                    partialWeekPolicy: e.target.value as CalendarCalculationConfig['partialWeekPolicy'],
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="count_as_partial">Pisahkan minggu parsial</option>
                <option value="proportional_threshold">Ambang batas ≥ 80% efektif</option>
              </select>
            </div>
          </div>
          <p className="text-[11px] text-slate-500">
            Catatan: Perubahan di panel ini bersifat pratinjau langsung. Untuk menyimpan permanen ke dokumen kalender resmi, gunakan <strong>AI Calendar Analyzer</strong> atau tombol pengesahan Admin.
          </p>
        </div>
      )}

      {/* 8 KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500">Tahun Pelajaran</div>
          <div className="font-mono text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
            {academicYear}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500">Semester</div>
          <div className="font-display text-lg font-extrabold text-indigo-600 dark:text-indigo-400 mt-0.5">
            {semesterLabel}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500">Rentang Periode</div>
          <div className="text-xs font-bold text-slate-800 dark:text-slate-100 mt-1">
            {startDate ? formatDateIndo(startDate) : '-'}
          </div>
          <div className="text-[10px] text-slate-400">
            s.d. {endDate ? formatDateIndo(endDate) : '-'}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500">Minggu Kalender</div>
          <div className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {calc.totalCalendarWeeks}
          </div>
          <div className="text-[10px] text-slate-400">
            {calc.totalCalendarDays} hari kalender
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500">Minggu Efektif / Parsial</div>
          <div className="font-mono text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {calc.effectiveWeeks}
            <span className="text-base font-bold text-amber-600 dark:text-amber-400 ml-1.5">
              / {calc.partialWeeks}
            </span>
          </div>
          <div className="text-[10px] text-slate-400">
            {calc.totalLearningWeeks} minggu bermuatan JP
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500">Minggu Tidak Efektif</div>
          <div className="font-mono text-2xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
            {calc.ineffectiveWeeks}
          </div>
          <div className="text-[10px] text-slate-400">
            {calc.needsVerificationWeeks > 0
              ? `${calc.needsVerificationWeeks} minggu perlu verifikasi`
              : `${calc.totalHolidayDays} hari libur`}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500">Hari Efektif</div>
          <div className="font-mono text-2xl font-extrabold text-sky-600 dark:text-sky-400 tabular-nums">
            {calc.totalEffectiveDays}
          </div>
          <div className="text-[10px] text-slate-400">
            dari {calc.totalSchoolDays} hari belajar ({calc.totalSpecialActivityDays} asesmen/kegiatan)
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] text-slate-500">Total JP Efektif</div>
          <div className="font-mono text-2xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
            {calc.totalEffectiveJp} JP
          </div>
          <div className="text-[10px] text-slate-400">
            {calc.totalEffectiveMinutes.toLocaleString('id-ID')} menit · −{calc.totalLostJp} JP terpotong
          </div>
        </div>
      </div>

      {/* Color-Coded Monthly Calendar Grid */}
      {monthGrids.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Peta Kalender Berwarna Per Bulan
            </h3>
            <div className="flex flex-wrap gap-2 text-[10px] font-semibold">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-emerald-200 border border-emerald-400" />
                Efektif
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-amber-200 border border-amber-400" />
                Parsial
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-rose-200 border border-rose-400" />
                Libur
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-violet-200 border border-violet-400" />
                Asesmen/Ujian
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-sky-200 border border-sky-400" />
                Kegiatan
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-teal-200 border border-teal-400" />
                Rapor
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-slate-200 border border-slate-400" />
                Akhir Pekan
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {monthGrids.map(([mk, mDays]) => {
              const firstWeekday = mDays[0].weekday; // 1=Mon..7=Sun
              const padCount = firstWeekday - 1;
              return (
                <div
                  key={mk}
                  className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-2"
                >
                  <div className="font-display text-xs font-bold text-slate-900 dark:text-white flex items-center justify-between">
                    <span>{formatMonthKeyIndo(mk)}</span>
                    <span className="font-mono text-[10px] font-semibold text-slate-500">
                      {calc.months.find((m) => m.monthKey === mk)?.effectiveJp ?? 0} JP
                    </span>
                  </div>
                  <div className="grid grid-cols-7 gap-1 text-[9px] font-bold text-center text-slate-400">
                    {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((h) => (
                      <div key={h}>{h}</div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {Array.from({ length: padCount }).map((_, idx) => (
                      <div key={`pad_${mk}_${idx}`} className="h-7" />
                    ))}
                    {mDays.map((day) => {
                      const titleParts = [
                        formatDateIndo(day.date),
                        day.isSchoolDay
                          ? `${day.effectiveJp}/${day.plannedJp} JP`
                          : 'Bukan hari belajar',
                        ...day.events.map(
                          (e) =>
                            `${e.name} (${DETAIL_CATEGORY_META[e.category]?.short || e.category})`,
                        ),
                      ];
                      return (
                        <div
                          key={day.date}
                          title={titleParts.join(' · ')}
                          className={`h-7 rounded-md border flex items-center justify-center text-[10px] font-mono font-bold select-none ${getDayCellClasses(day)}`}
                        >
                          {Number(day.date.slice(8, 10))}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 10-Column Weekly Effective Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Tabel Rincian Minggu Efektif (Audit Harian → Mingguan)
          </h3>
          <span className="text-[11px] text-slate-500">
            {calc.weeks.length} minggu
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold text-slate-600 dark:text-slate-300">
              <tr>
                <th className="py-2.5 px-2 text-center w-10">Mg</th>
                <th className="py-2.5 px-2.5 text-center whitespace-nowrap">Rentang</th>
                <th className="py-2.5 px-2.5 text-left min-w-[110px]">Bulan</th>
                <th className="py-2.5 px-2 text-center">H. Belajar</th>
                <th className="py-2.5 px-2 text-center">Libur</th>
                <th className="py-2.5 px-2 text-center">H. Efektif</th>
                <th className="py-2.5 px-2 text-center">JP Efektif</th>
                <th className="py-2.5 px-2.5 text-left min-w-[160px]">Kegiatan</th>
                <th className="py-2.5 px-2 text-center whitespace-nowrap">Status</th>
                <th className="py-2.5 px-2.5 text-left min-w-[170px]">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
              {calc.weeks.map((w) => {
                const sMeta = WEEK_STATUS_META[w.status];
                return (
                  <tr key={w.weekKey} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-2 text-center font-mono font-bold text-slate-700 dark:text-slate-300">
                      {w.weekNumber}
                    </td>
                    <td className="py-2 px-2.5 text-center font-mono text-[11px] whitespace-nowrap">
                      {w.startDate}
                      <div className="text-[10px] text-slate-400">s.d. {w.endDate}</div>
                    </td>
                    <td className="py-2 px-2.5 text-slate-700 dark:text-slate-300">
                      {w.monthLabel}
                    </td>
                    <td className="py-2 px-2 text-center font-mono">{w.availableSchoolDays}</td>
                    <td className="py-2 px-2 text-center font-mono text-rose-600 dark:text-rose-400">
                      {w.holidayDays}
                    </td>
                    <td className="py-2 px-2 text-center font-mono font-semibold">
                      {w.effectiveDays}
                    </td>
                    <td className="py-2 px-2 text-center font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      {w.effectiveJp}
                      {w.lostJp > 0 && (
                        <div className="text-[10px] font-normal text-slate-400">
                          −{w.lostJp}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-2.5 text-[11px] text-slate-600 dark:text-slate-300">
                      {w.importantEvents.join('; ') || '-'}
                    </td>
                    <td className="py-2 px-2 text-center whitespace-nowrap">
                      <span
                        className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full border ${sMeta.badgeClass}`}
                      >
                        {sMeta.label}
                      </span>
                    </td>
                    <td className="py-2 px-2.5 text-[11px] text-slate-500">{w.note}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-slate-100 dark:bg-slate-800 font-bold tabular-nums">
              <tr>
                <td colSpan={3} className="py-2.5 px-3 text-center">
                  TOTAL
                </td>
                <td className="py-2.5 px-2 text-center font-mono">{calc.totalSchoolDays}</td>
                <td className="py-2.5 px-2 text-center font-mono text-rose-600 dark:text-rose-400">
                  {calc.totalHolidayDays}
                </td>
                <td className="py-2.5 px-2 text-center font-mono">{calc.totalEffectiveDays}</td>
                <td className="py-2.5 px-2 text-center font-mono text-indigo-700 dark:text-indigo-300">
                  {calc.totalEffectiveJp}
                </td>
                <td colSpan={3} className="py-2.5 px-3 text-[11px] font-normal text-slate-600 dark:text-slate-300">
                  {calc.effectiveWeeks} efektif · {calc.partialWeeks} parsial · {calc.ineffectiveWeeks} tidak efektif
                  {calc.weekendHolidaysCount > 0 ? ` · ${calc.weekendHolidaysCount} libur di akhir pekan` : ''}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Monthly Summary Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Rekapitulasi Per Bulan
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold text-slate-600 dark:text-slate-300">
              <tr>
                <th className="py-2.5 px-3 text-left">Bulan</th>
                <th className="py-2.5 px-2 text-center">Minggu</th>
                <th className="py-2.5 px-2 text-center">Mg Efektif</th>
                <th className="py-2.5 px-2 text-center">Mg Parsial</th>
                <th className="py-2.5 px-2 text-center">Tdk Efektif</th>
                <th className="py-2.5 px-2 text-center">H. Belajar</th>
                <th className="py-2.5 px-2 text-center">H. Efektif</th>
                <th className="py-2.5 px-2 text-center">JP Efektif</th>
                <th className="py-2.5 px-2 text-center">JP Kurang</th>
                <th className="py-2.5 px-3 text-left min-w-[180px]">Kegiatan Penting</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
              {calc.months.map((m) => (
                <tr key={m.monthKey} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2 px-3 font-semibold text-slate-800 dark:text-slate-100">
                    {m.monthLabel}
                  </td>
                  <td className="py-2 px-2 text-center font-mono">{m.weekCount}</td>
                  <td className="py-2 px-2 text-center font-mono text-emerald-600 dark:text-emerald-400">
                    {m.effectiveWeeks}
                  </td>
                  <td className="py-2 px-2 text-center font-mono text-amber-600 dark:text-amber-400">
                    {m.partialWeeks}
                  </td>
                  <td className="py-2 px-2 text-center font-mono text-rose-600 dark:text-rose-400">
                    {m.ineffectiveWeeks}
                  </td>
                  <td className="py-2 px-2 text-center font-mono">{m.availableSchoolDays}</td>
                  <td className="py-2 px-2 text-center font-mono font-semibold">
                    {m.effectiveDays}
                  </td>
                  <td className="py-2 px-2 text-center font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    {m.effectiveJp}
                  </td>
                  <td className="py-2 px-2 text-center font-mono text-slate-500">{m.lostJp}</td>
                  <td className="py-2 px-3 text-[11px] text-slate-600 dark:text-slate-300">
                    {m.importantEvents.join('; ') || '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Ganjil / Genap + Annual Recap */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { label: 'Semester Ganjil', data: annualRecap.ganjilCalc, cal: annualRecap.ganjilCal },
          { label: 'Semester Genap', data: annualRecap.genapCalc, cal: annualRecap.genapCal },
          {
            label: `Rekap Tahunan ${academicYear}`,
            data: annualRecap.ganjilCalc && annualRecap.genapCalc ? annualRecap.annualCalc : null,
            cal: null,
          },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="font-display text-xs font-bold text-slate-900 dark:text-white">
                {card.label}
              </div>
              {card.cal && (
                <span className="text-[10px] font-mono text-slate-400">
                  v{card.cal.version}
                </span>
              )}
            </div>
            {card.data ? (
              <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 p-2">
                  <div className="font-mono text-sm font-extrabold text-emerald-700 dark:text-emerald-300">
                    {card.data.effectiveWeeks}/{card.data.partialWeeks}
                  </div>
                  <div className="text-[10px] text-slate-500">Mg Ef/Prs</div>
                </div>
                <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/30 p-2">
                  <div className="font-mono text-sm font-extrabold text-sky-700 dark:text-sky-300">
                    {card.data.totalEffectiveDays}
                  </div>
                  <div className="text-[10px] text-slate-500">Hari Ef.</div>
                </div>
                <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 p-2">
                  <div className="font-mono text-sm font-extrabold text-indigo-700 dark:text-indigo-300">
                    {card.data.totalEffectiveJp}
                  </div>
                  <div className="text-[10px] text-slate-500">Total JP</div>
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-slate-400 py-3">
                {card.label.startsWith('Rekap')
                  ? 'Lengkapi kalender Ganjil dan Genap untuk melihat akumulasi tahunan otomatis.'
                  : 'Kalender semester ini belum tersedia.'}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
