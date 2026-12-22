import type {
  CalendarAnalysisStatus,
  CalendarCalculationConfig,
  CalendarDetailCategory,
  CalendarEvent,
  CalendarEventCategory,
  CalendarExtractedEvent,
  CalendarImpactLevel,
  SchoolCalendar,
  Semester,
} from '../types/edulog';
import { formatMonthKeyIndo, getIsoWeekday, parseYmdUtc, toYmdUtc } from './adminCalc';

export const DEFAULT_CALC_CONFIG: CalendarCalculationConfig = {
  schoolDays: [1, 2, 3, 4, 5],
  jpPerDay: { '1': 8, '2': 8, '3': 8, '4': 8, '5': 6, '6': 0, '7': 0 },
  jpDurationMinutes: 40,
  dailyHours: {
    '1': '07:00–13:20',
    '2': '07:00–13:20',
    '3': '07:00–13:20',
    '4': '07:00–13:20',
    '5': '07:00–11:40',
    '6': '',
    '7': '',
  },
  weekendHolidayPolicy: 'ignore',
  partialDayPolicy: 'reduce_half',
  partialWeekPolicy: 'count_as_partial',
  schoolActivityPolicy: 'by_event_flag',
  notes: '',
};

export const ANALYSIS_STATUS_META: Record<
  CalendarAnalysisStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  not_uploaded: {
    label: 'Belum diunggah',
    badgeClass: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    dotClass: 'bg-slate-400',
  },
  processing: {
    label: 'Sedang diproses',
    badgeClass: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
    dotClass: 'bg-sky-500 animate-pulse',
  },
  analyzed: {
    label: 'Analisis selesai',
    badgeClass: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
    dotClass: 'bg-indigo-500',
  },
  needs_verification: {
    label: 'Perlu verifikasi',
    badgeClass: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
    dotClass: 'bg-amber-500',
  },
  awaiting_approval: {
    label: 'Menunggu pengesahan admin',
    badgeClass: 'bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300',
    dotClass: 'bg-violet-500',
  },
  approved: {
    label: 'Disahkan',
    badgeClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
    dotClass: 'bg-emerald-500',
  },
  rejected: {
    label: 'Ditolak / Perlu revisi',
    badgeClass: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
    dotClass: 'bg-rose-500',
  },
  superseded: {
    label: 'Digantikan versi terbaru',
    badgeClass: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
    dotClass: 'bg-slate-500',
  },
};

export const DETAIL_CATEGORY_META: Record<
  CalendarDetailCategory,
  { label: string; short: string; colorHex: string; chipClass: string; legacy: CalendarEventCategory; defaultImpact: CalendarImpactLevel }
> = {
  hari_belajar_efektif: {
    label: 'Hari Belajar Efektif',
    short: 'Efektif',
    colorHex: '#059669',
    chipClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
    legacy: 'kegiatan_sekolah',
    defaultImpact: 'none',
  },
  libur_nasional: {
    label: 'Libur Nasional',
    short: 'Libur Nas.',
    colorHex: '#DC2626',
    chipClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900',
    legacy: 'libur',
    defaultImpact: 'full',
  },
  libur_keagamaan: {
    label: 'Libur Keagamaan',
    short: 'Libur Agama',
    colorHex: '#E11D48',
    chipClass: 'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/40 dark:text-pink-300 dark:border-pink-900',
    legacy: 'libur',
    defaultImpact: 'full',
  },
  libur_daerah: {
    label: 'Libur Daerah',
    short: 'Libur Daerah',
    colorHex: '#B91C1C',
    chipClass: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900',
    legacy: 'libur',
    defaultImpact: 'full',
  },
  libur_sekolah: {
    label: 'Libur Sekolah / Semester',
    short: 'Libur Sek.',
    colorHex: '#F97316',
    chipClass: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-900',
    legacy: 'libur',
    defaultImpact: 'full',
  },
  asesmen: {
    label: 'Asesmen (STS/PTS)',
    short: 'Asesmen',
    colorHex: '#7C3AED',
    chipClass: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900',
    legacy: 'asesmen',
    defaultImpact: 'full',
  },
  ujian: {
    label: 'Ujian (SAS/PAS/US)',
    short: 'Ujian',
    colorHex: '#D97706',
    chipClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
    legacy: 'ujian',
    defaultImpact: 'full',
  },
  kegiatan_sekolah: {
    label: 'Kegiatan Sekolah',
    short: 'Kegiatan',
    colorHex: '#0284C7',
    chipClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900',
    legacy: 'kegiatan_sekolah',
    defaultImpact: 'partial',
  },
  pembagian_rapor: {
    label: 'Pembagian Rapor',
    short: 'Rapor',
    colorHex: '#0D9488',
    chipClass: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-900',
    legacy: 'kegiatan_khusus',
    defaultImpact: 'full',
  },
  kegiatan_lainnya: {
    label: 'Kegiatan Lainnya',
    short: 'Lainnya',
    colorHex: '#64748B',
    chipClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    legacy: 'kegiatan_khusus',
    defaultImpact: 'none',
  },
};

export function mapLegacyEventToExtracted(ev: CalendarEvent, semester: Semester): CalendarExtractedEvent {
  const detailCat: CalendarDetailCategory =
    ev.detailCategory ||
    (ev.category === 'libur'
      ? 'libur_sekolah'
      : ev.category === 'asesmen'
        ? 'asesmen'
        : ev.category === 'ujian'
          ? 'ujian'
          : ev.category === 'kegiatan_khusus'
            ? 'kegiatan_lainnya'
            : 'kegiatan_sekolah');

  const impact: CalendarImpactLevel =
    ev.impactLevel || (ev.affectsEffectiveWeek ? 'full' : 'none');

  return {
    id: ev.id,
    name: ev.title,
    startDate: ev.startDate,
    endDate: ev.endDate || ev.startDate,
    category: detailCat,
    description: ev.description || '',
    semester,
    sourcePage: ev.sourcePage ?? 0,
    confidence: ev.confidence ?? 1,
    impactLevel: impact,
    partialJpRatio: ev.partialJpRatio,
    verificationStatus: ev.verificationStatus || 'approved',
  };
}

export function mapExtractedToLegacyEvent(ev: CalendarExtractedEvent): CalendarEvent {
  const meta = DETAIL_CATEGORY_META[ev.category] || DETAIL_CATEGORY_META.kegiatan_lainnya;
  return {
    id: ev.id,
    title: ev.name.slice(0, 140),
    category: meta.legacy,
    startDate: ev.startDate,
    endDate: ev.endDate || ev.startDate,
    affectsEffectiveWeek: ev.impactLevel === 'full',
    description: (ev.description || '').slice(0, 300),
    detailCategory: ev.category,
    impactLevel: ev.impactLevel,
    partialJpRatio: ev.partialJpRatio,
    sourcePage: ev.sourcePage,
    confidence: ev.confidence,
    verificationStatus: ev.verificationStatus,
  };
}

export type DayClassification =
  | 'non_school_day'
  | 'effective'
  | 'partial'
  | 'holiday'
  | 'special_activity'
  | 'assessment'
  | 'report_card'
  | 'needs_verification';

export interface AnalyzedDayEntry {
  date: string; // YYYY-MM-DD
  weekday: number; // 1=Mon..7=Sun
  monthKey: string; // YYYY-MM
  isSchoolDay: boolean;
  plannedJp: number;
  effectiveJp: number;
  lostJp: number;
  classification: DayClassification;
  weekendHolidayFlagged: boolean;
  events: CalendarExtractedEvent[];
  dominantCategory: CalendarDetailCategory | null;
}

export type WeekEffectiveStatus =
  | 'effective'
  | 'partial'
  | 'ineffective'
  | 'needs_verification';

export interface AnalyzedWeekRow {
  weekNumber: number;
  weekKey: string; // ISO Monday YYYY-MM-DD
  startDate: string;
  endDate: string;
  monthKeys: string[];
  monthLabel: string;
  isPartialWeek: boolean;
  calendarDaysInRange: number;
  availableSchoolDays: number;
  holidayDays: number;
  specialActivityDays: number;
  partialDays: number;
  effectiveDays: number; // can include 0.5 for partial days when policy reduces JP
  plannedJp: number;
  effectiveJp: number;
  lostJp: number;
  importantEvents: string[];
  status: WeekEffectiveStatus;
  note: string;
  days: AnalyzedDayEntry[];
}

export interface AnalyzedMonthSummary {
  monthKey: string;
  monthLabel: string;
  calendarDays: number;
  weekCount: number;
  effectiveWeeks: number;
  partialWeeks: number;
  ineffectiveWeeks: number;
  availableSchoolDays: number;
  holidayDays: number;
  specialActivityDays: number;
  effectiveDays: number;
  plannedJp: number;
  effectiveJp: number;
  lostJp: number;
  importantEvents: string[];
}

export interface DeterministicCalendarResult {
  startDate: string;
  endDate: string;
  totalCalendarDays: number;
  totalCalendarWeeks: number;
  totalLearningWeeks: number; // weeks with >= 1 effective JP
  effectiveWeeks: number;
  partialWeeks: number;
  ineffectiveWeeks: number;
  needsVerificationWeeks: number;
  totalSchoolDays: number;
  totalHolidayDays: number;
  totalSpecialActivityDays: number;
  totalEffectiveDays: number;
  totalPlannedJp: number;
  totalEffectiveJp: number;
  totalLostJp: number;
  totalEffectiveMinutes: number;
  weekendHolidaysCount: number;
  overlappingDatesCount: number;
  unreadableEventCount: number;
  weeks: AnalyzedWeekRow[];
  months: AnalyzedMonthSummary[];
  days: AnalyzedDayEntry[];
}

const HOLIDAY_CATS = new Set<CalendarDetailCategory>([
  'libur_nasional',
  'libur_keagamaan',
  'libur_daerah',
  'libur_sekolah',
]);

function isHolidayCategory(cat: CalendarDetailCategory): boolean {
  return HOLIDAY_CATS.has(cat);
}

function getEffectiveDayRatio(
  matchingEvents: CalendarExtractedEvent[],
  config: CalendarCalculationConfig,
): {
  ratio: number; // 0..1 of planned JP remaining
  classification: DayClassification;
  dominantCategory: CalendarDetailCategory | null;
  hasNeedsVerification: boolean;
} {
  if (matchingEvents.length === 0) {
    return {
      ratio: 1,
      classification: 'effective',
      dominantCategory: 'hari_belajar_efektif',
      hasNeedsVerification: false,
    };
  }

  let hasFullBlock = false;
  let hasHoliday = false;
  let hasAssessment = false;
  let hasReportCard = false;
  let hasNeedsVerification = false;
  let worstPartialLossRatio = 0; // 0..1 JP loss
  let dominant: CalendarDetailCategory | null = matchingEvents[0].category;

  for (const ev of matchingEvents) {
    if (ev.verificationStatus === 'needs_verification' || ev.verificationStatus === 'conflict') {
      hasNeedsVerification = true;
    }

    const evIsHoliday = isHolidayCategory(ev.category);
    const evIsAssess = ev.category === 'asesmen' || ev.category === 'ujian';
    const evIsReport = ev.category === 'pembagian_rapor';

    if (evIsHoliday) {
      hasHoliday = true;
      dominant = ev.category;
    } else if (evIsAssess && !hasHoliday) {
      hasAssessment = true;
      dominant = ev.category;
    } else if (evIsReport && !hasHoliday && !hasAssessment) {
      hasReportCard = true;
      dominant = ev.category;
    }

    // Decide impact strictly from policies (deduplicated per day — never double-subtracted!)
    if (ev.category === 'hari_belajar_efektif') {
      continue;
    }

    if (ev.category === 'kegiatan_sekolah' || ev.category === 'kegiatan_lainnya') {
      if (config.schoolActivityPolicy === 'effective') continue;
      if (config.schoolActivityPolicy === 'non_effective') {
        hasFullBlock = true;
        continue;
      }
      // by_event_flag falls through to ev.impactLevel
    }

    if (ev.impactLevel === 'full' || evIsHoliday) {
      hasFullBlock = true;
      worstPartialLossRatio = 1;
    } else if (ev.impactLevel === 'partial') {
      if (config.partialDayPolicy === 'keep_full') {
        // Keep full JP even on partial event
      } else if (config.partialDayPolicy === 'reduce_half') {
        worstPartialLossRatio = Math.max(worstPartialLossRatio, 0.5);
      } else {
        const custom =
          typeof ev.partialJpRatio === 'number' && Number.isFinite(ev.partialJpRatio)
            ? Math.min(1, Math.max(0, ev.partialJpRatio))
            : 0.5;
        worstPartialLossRatio = Math.max(worstPartialLossRatio, custom);
      }
    }
  }

  if (hasFullBlock) {
    return {
      ratio: 0,
      classification: hasHoliday
        ? 'holiday'
        : hasAssessment
          ? 'assessment'
          : hasReportCard
            ? 'report_card'
            : 'special_activity',
      dominantCategory: dominant,
      hasNeedsVerification,
    };
  }

  const remainingRatio = Math.max(0, Math.min(1, 1 - worstPartialLossRatio));
  if (remainingRatio < 1) {
    return {
      ratio: remainingRatio,
      classification: 'partial',
      dominantCategory: dominant,
      hasNeedsVerification,
    };
  }

  return {
    ratio: 1,
    classification: hasNeedsVerification ? 'needs_verification' : 'effective',
    dominantCategory: dominant,
    hasNeedsVerification,
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Deterministic calculation engine producing BOTH:
 *  - Week-by-week effective week analysis (with partial weeks separated cleanly)
 *  - Day-by-day effective days and per-day JP accounting (zero AI arithmetic!)
 * Overlapping events on the same date are strictly deduplicated and never double-counted.
 */
export function runDeterministicCalendarCalculation(
  startDate: string,
  endDate: string,
  events: CalendarExtractedEvent[],
  configInput?: Partial<CalendarCalculationConfig>,
): DeterministicCalendarResult {
  const config: CalendarCalculationConfig = {
    ...DEFAULT_CALC_CONFIG,
    ...configInput,
    jpPerDay: { ...DEFAULT_CALC_CONFIG.jpPerDay, ...(configInput?.jpPerDay || {}) },
    schoolDays:
      configInput?.schoolDays && configInput.schoolDays.length > 0
        ? configInput.schoolDays
        : DEFAULT_CALC_CONFIG.schoolDays,
  };

  const empty: DeterministicCalendarResult = {
    startDate,
    endDate,
    totalCalendarDays: 0,
    totalCalendarWeeks: 0,
    totalLearningWeeks: 0,
    effectiveWeeks: 0,
    partialWeeks: 0,
    ineffectiveWeeks: 0,
    needsVerificationWeeks: 0,
    totalSchoolDays: 0,
    totalHolidayDays: 0,
    totalSpecialActivityDays: 0,
    totalEffectiveDays: 0,
    totalPlannedJp: 0,
    totalEffectiveJp: 0,
    totalLostJp: 0,
    totalEffectiveMinutes: 0,
    weekendHolidaysCount: 0,
    overlappingDatesCount: 0,
    unreadableEventCount: 0,
    weeks: [],
    months: [],
    days: [],
  };

  const start = parseYmdUtc(startDate);
  const end = parseYmdUtc(endDate);
  if (!start || !end || end < start) return empty;

  const activeDaysSet = new Set(config.schoolDays);
  const validEvents = (events || []).filter((ev) => {
    const s = parseYmdUtc(ev.startDate);
    if (!s) return false;
    return true;
  });
  const unreadableEventCount = (events || []).filter(
    (ev) => !parseYmdUtc(ev.startDate),
  ).length;

  // Build exact day-by-day entries
  const days: AnalyzedDayEntry[] = [];
  let overlappingDatesCount = 0;
  let weekendHolidaysCount = 0;

  const cursor = new Date(start.getTime());
  while (cursor <= end) {
    const ymd = toYmdUtc(cursor);
    const weekday = getIsoWeekday(cursor);
    const monthKey = ymd.slice(0, 7);
    const isSchoolDay = activeDaysSet.has(weekday);
    const plannedJp = isSchoolDay
      ? Math.max(0, Number(config.jpPerDay[String(weekday)] ?? 0))
      : 0;

    const matching = validEvents.filter((ev) => {
      const evEnd = parseYmdUtc(ev.endDate) ? ev.endDate : ev.startDate;
      return ymd >= ev.startDate && ymd <= evEnd;
    });

    if (matching.length > 1) {
      overlappingDatesCount += 1;
    }

    const holidayOnThisDay = matching.some((e) => isHolidayCategory(e.category));

    if (!isSchoolDay) {
      const flagged = holidayOnThisDay && config.weekendHolidayPolicy === 'flag_only';
      if (holidayOnThisDay) weekendHolidaysCount += 1;
      days.push({
        date: ymd,
        weekday,
        monthKey,
        isSchoolDay: false,
        plannedJp: 0,
        effectiveJp: 0,
        lostJp: 0,
        classification: 'non_school_day',
        weekendHolidayFlagged: flagged,
        events: matching,
        dominantCategory: holidayOnThisDay
          ? matching.find((e) => isHolidayCategory(e.category))?.category || null
          : matching[0]?.category || null,
      });
    } else {
      const evalDay = getEffectiveDayRatio(matching, config);
      const effectiveJp = round1(plannedJp * evalDay.ratio);
      const lostJp = round1(plannedJp - effectiveJp);
      days.push({
        date: ymd,
        weekday,
        monthKey,
        isSchoolDay: true,
        plannedJp,
        effectiveJp,
        lostJp,
        classification: evalDay.classification,
        weekendHolidayFlagged: false,
        events: matching,
        dominantCategory: evalDay.dominantCategory,
      });
    }

    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  // Group into ISO Monday-based weeks
  const weekBuckets = new Map<string, AnalyzedDayEntry[]>();
  for (const day of days) {
    const dt = parseYmdUtc(day.date)!;
    const monday = new Date(dt.getTime());
    monday.setUTCDate(monday.getUTCDate() - (day.weekday - 1));
    const weekKey = toYmdUtc(monday);
    const list = weekBuckets.get(weekKey) || [];
    list.push(day);
    weekBuckets.set(weekKey, list);
  }

  const weeks: AnalyzedWeekRow[] = [];
  const expectedDaysPerFullWeek = Math.max(1, config.schoolDays.length);
  const sortedWeekEntries = Array.from(weekBuckets.entries()).sort(([a], [b]) =>
    a.localeCompare(b),
  );

  sortedWeekEntries.forEach(([weekKey, wDays], idx) => {
    const wStart = wDays[0].date;
    const wEnd = wDays[wDays.length - 1].date;
    const schoolEntries = wDays.filter((d) => d.isSchoolDay);
    const availableSchoolDays = schoolEntries.length;
    const isPartialWeek = availableSchoolDays < expectedDaysPerFullWeek;

    const holidayDays = schoolEntries.filter((d) => d.classification === 'holiday').length;
    const specialActivityDays = schoolEntries.filter(
      (d) =>
        d.classification === 'assessment' ||
        d.classification === 'report_card' ||
        d.classification === 'special_activity',
    ).length;
    const partialDays = schoolEntries.filter((d) => d.classification === 'partial').length;
    const effectiveDays = round1(
      schoolEntries.reduce((sum, d) => {
        if (d.plannedJp <= 0) return sum;
        return sum + d.effectiveJp / d.plannedJp;
      }, 0),
    );
    const plannedJp = round1(schoolEntries.reduce((s, d) => s + d.plannedJp, 0));
    const effectiveJp = round1(schoolEntries.reduce((s, d) => s + d.effectiveJp, 0));
    const lostJp = round1(schoolEntries.reduce((s, d) => s + d.lostJp, 0));

    const monthKeys = Array.from(new Set(wDays.map((d) => d.monthKey)));
    const monthLabel =
      monthKeys.length === 1
        ? formatMonthKeyIndo(monthKeys[0])
        : `${formatMonthKeyIndo(monthKeys[0])} – ${formatMonthKeyIndo(monthKeys[monthKeys.length - 1])}`;

    const eventNameSet = new Set<string>();
    let hasNeedsVerif = false;
    wDays.forEach((d) => {
      if (d.classification === 'needs_verification') hasNeedsVerif = true;
      d.events.forEach((e) => {
        if (e.category !== 'hari_belajar_efektif') eventNameSet.add(e.name);
        if (e.verificationStatus === 'needs_verification' || e.verificationStatus === 'conflict') {
          hasNeedsVerif = true;
        }
      });
    });

    // Determine week status carefully: 1 holiday in a 5-day week does NOT turn whole week ineffective!
    let status: WeekEffectiveStatus = 'effective';
    if (availableSchoolDays === 0 || effectiveJp <= 0) {
      status = 'ineffective';
    } else if (hasNeedsVerif) {
      status = 'needs_verification';
    } else if (config.partialWeekPolicy === 'proportional_threshold') {
      const effRatio = plannedJp > 0 ? effectiveJp / plannedJp : 0;
      if (effRatio >= 0.8 && !isPartialWeek) status = 'effective';
      else if (effRatio >= 0.4) status = 'partial';
      else status = 'ineffective';
    } else {
      // count_as_partial policy: transparent separation of full vs partial weeks
      if (!isPartialWeek && lostJp === 0) status = 'effective';
      else if (effectiveJp > 0) status = 'partial';
      else status = 'ineffective';
    }

    const notes: string[] = [];
    if (isPartialWeek) notes.push(`Minggu parsial (${availableSchoolDays}/${expectedDaysPerFullWeek} hari belajar)`);
    if (holidayDays > 0) notes.push(`${holidayDays} hari libur`);
    if (specialActivityDays > 0) notes.push(`${specialActivityDays} hari asesmen/kegiatan penuh`);
    if (partialDays > 0) notes.push(`${partialDays} hari belajar sebagian`);
    if (hasNeedsVerif) notes.push('Ada tanggal perlu diverifikasi admin');

    weeks.push({
      weekNumber: idx + 1,
      weekKey,
      startDate: wStart,
      endDate: wEnd,
      monthKeys,
      monthLabel,
      isPartialWeek,
      calendarDaysInRange: wDays.length,
      availableSchoolDays,
      holidayDays,
      specialActivityDays,
      partialDays,
      effectiveDays,
      plannedJp,
      effectiveJp,
      lostJp,
      importantEvents: Array.from(eventNameSet),
      status,
      note: notes.length > 0 ? notes.join(' · ') : 'Minggu belajar normal',
      days: wDays,
    });
  });

  // Group monthly summaries directly from days (exact day accounting!) + week counts
  const monthBuckets = new Map<string, AnalyzedDayEntry[]>();
  days.forEach((d) => {
    const list = monthBuckets.get(d.monthKey) || [];
    list.push(d);
    monthBuckets.set(d.monthKey, list);
  });

  const months: AnalyzedMonthSummary[] = Array.from(monthBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, mDays]) => {
      const mSchool = mDays.filter((d) => d.isSchoolDay);
      const mHoliday = mSchool.filter((d) => d.classification === 'holiday').length;
      const mSpecial = mSchool.filter(
        (d) =>
          d.classification === 'assessment' ||
          d.classification === 'report_card' ||
          d.classification === 'special_activity',
      ).length;
      const mEffDays = round1(
        mSchool.reduce((s, d) => (d.plannedJp > 0 ? s + d.effectiveJp / d.plannedJp : s), 0),
      );
      const mPlannedJp = round1(mSchool.reduce((s, d) => s + d.plannedJp, 0));
      const mEffJp = round1(mSchool.reduce((s, d) => s + d.effectiveJp, 0));
      const mLostJp = round1(mSchool.reduce((s, d) => s + d.lostJp, 0));
      const evNames = Array.from(
        new Set(
          mDays.flatMap((d) =>
            d.events.filter((e) => e.category !== 'hari_belajar_efektif').map((e) => e.name),
          ),
        ),
      );

      // Assign weeks overlapping this month primarily by majority of days in month
      const mWeeks = weeks.filter((w) => {
        const daysInM = w.days.filter((d) => d.monthKey === monthKey).length;
        return daysInM >= w.days.length / 2;
      });

      return {
        monthKey,
        monthLabel: formatMonthKeyIndo(monthKey),
        calendarDays: mDays.length,
        weekCount: mWeeks.length,
        effectiveWeeks: mWeeks.filter((w) => w.status === 'effective').length,
        partialWeeks: mWeeks.filter((w) => w.status === 'partial').length,
        ineffectiveWeeks: mWeeks.filter((w) => w.status === 'ineffective').length,
        availableSchoolDays: mSchool.length,
        holidayDays: mHoliday,
        specialActivityDays: mSpecial,
        effectiveDays: mEffDays,
        plannedJp: mPlannedJp,
        effectiveJp: mEffJp,
        lostJp: mLostJp,
        importantEvents: evNames,
      };
    });

  const schoolDaysAll = days.filter((d) => d.isSchoolDay);
  const totalSchoolDays = schoolDaysAll.length;
  const totalHolidayDays = schoolDaysAll.filter((d) => d.classification === 'holiday').length;
  const totalSpecialActivityDays = schoolDaysAll.filter(
    (d) =>
      d.classification === 'assessment' ||
      d.classification === 'report_card' ||
      d.classification === 'special_activity',
  ).length;
  const totalEffectiveDays = round1(
    schoolDaysAll.reduce((s, d) => (d.plannedJp > 0 ? s + d.effectiveJp / d.plannedJp : s), 0),
  );
  const totalPlannedJp = round1(schoolDaysAll.reduce((s, d) => s + d.plannedJp, 0));
  const totalEffectiveJp = round1(schoolDaysAll.reduce((s, d) => s + d.effectiveJp, 0));
  const totalLostJp = round1(schoolDaysAll.reduce((s, d) => s + d.lostJp, 0));

  return {
    startDate,
    endDate,
    totalCalendarDays: days.length,
    totalCalendarWeeks: weeks.length,
    totalLearningWeeks: weeks.filter((w) => w.effectiveJp > 0).length,
    effectiveWeeks: weeks.filter((w) => w.status === 'effective').length,
    partialWeeks: weeks.filter((w) => w.status === 'partial').length,
    ineffectiveWeeks: weeks.filter((w) => w.status === 'ineffective').length,
    needsVerificationWeeks: weeks.filter((w) => w.status === 'needs_verification').length,
    totalSchoolDays,
    totalHolidayDays,
    totalSpecialActivityDays,
    totalEffectiveDays,
    totalPlannedJp,
    totalEffectiveJp,
    totalLostJp,
    totalEffectiveMinutes: Math.round(totalEffectiveJp * Math.max(1, config.jpDurationMinutes)),
    weekendHolidaysCount,
    overlappingDatesCount,
    unreadableEventCount,
    weeks,
    months,
    days,
  };
}

export interface CalendarVersionDiff {
  addedEvents: CalendarExtractedEvent[];
  removedEvents: CalendarEvent[];
  changedDates: Array<{
    name: string;
    oldRange: string;
    newRange: string;
  }>;
  semesterRangeChanged: boolean;
  oldRange: string;
  newRange: string;
  effectiveWeeksDelta: number;
  effectiveDaysDelta: number;
  effectiveJpDelta: number;
}

export function diffCalendarVersions(
  oldCalendar: SchoolCalendar | null,
  newStartDate: string,
  newEndDate: string,
  newEvents: CalendarExtractedEvent[],
  calcConfig: CalendarCalculationConfig,
): CalendarVersionDiff | null {
  if (!oldCalendar) return null;

  const oldExtracted = oldCalendar.events.map((e) =>
    mapLegacyEventToExtracted(e, oldCalendar.semester),
  );
  const oldCalc = runDeterministicCalendarCalculation(
    oldCalendar.startDate,
    oldCalendar.endDate,
    oldExtracted,
    oldCalendar.calcConfig || { ...calcConfig, schoolDays: oldCalendar.schoolDays },
  );
  const newCalc = runDeterministicCalendarCalculation(
    newStartDate,
    newEndDate,
    newEvents,
    calcConfig,
  );

  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  const oldByName = new Map(oldCalendar.events.map((e) => [norm(e.title), e]));
  const newByName = new Map(newEvents.map((e) => [norm(e.name), e]));

  const addedEvents: CalendarExtractedEvent[] = [];
  const changedDates: CalendarVersionDiff['changedDates'] = [];
  for (const ev of newEvents) {
    const match = oldByName.get(norm(ev.name));
    if (!match) {
      addedEvents.push(ev);
    } else if (match.startDate !== ev.startDate || match.endDate !== ev.endDate) {
      changedDates.push({
        name: ev.name,
        oldRange: `${match.startDate} s.d. ${match.endDate}`,
        newRange: `${ev.startDate} s.d. ${ev.endDate}`,
      });
    }
  }

  const removedEvents = oldCalendar.events.filter((e) => !newByName.has(norm(e.title)));
  const semesterRangeChanged =
    oldCalendar.startDate !== newStartDate || oldCalendar.endDate !== newEndDate;

  return {
    addedEvents,
    removedEvents,
    changedDates,
    semesterRangeChanged,
    oldRange: `${oldCalendar.startDate} s.d. ${oldCalendar.endDate}`,
    newRange: `${newStartDate} s.d. ${newEndDate}`,
    effectiveWeeksDelta: newCalc.effectiveWeeks - oldCalc.effectiveWeeks,
    effectiveDaysDelta: round1(newCalc.totalEffectiveDays - oldCalc.totalEffectiveDays),
    effectiveJpDelta: round1(newCalc.totalEffectiveJp - oldCalc.totalEffectiveJp),
  };
}
