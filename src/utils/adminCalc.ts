import {
  formatDateIndo,
  type AdminDocStatus,
  type CalendarEvent,
  type CalendarEventCategory,
  type CurriculumPlan,
  type EffectiveWeekMonthOverride,
  type EffectiveWeekPlan,
  type LearningObjective,
  type LessonPlan,
  type ScheduleSlot,
  type SchoolCalendar,
  type Semester,
  type StudentGrade,
  type TeachingJournal,
  type TeachingSchedule,
  type UserProfile,
} from '../types/edulog';

export const DEFAULT_SCHOOL_ID = 'school_default';

export function resolveSchoolId(user?: Pick<UserProfile, 'schoolId'> | null): string {
  const raw = user?.schoolId?.trim();
  if (raw && /^[a-zA-Z0-9_-]{1,80}$/.test(raw)) return raw;
  return DEFAULT_SCHOOL_ID;
}

export const ADMIN_STATUS_META: Record<
  AdminDocStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  not_created: {
    label: 'Belum dibuat',
    badgeClass: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    dotClass: 'bg-slate-400',
  },
  draft: {
    label: 'Draf',
    badgeClass: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
    dotClass: 'bg-amber-500',
  },
  review: {
    label: 'Perlu diperiksa',
    badgeClass: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
    dotClass: 'bg-sky-500',
  },
  final: {
    label: 'Final',
    badgeClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
    dotClass: 'bg-emerald-500',
  },
  needs_update: {
    label: 'Perlu diperbarui',
    badgeClass: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
    dotClass: 'bg-rose-500',
  },
};

export const CALENDAR_CATEGORY_META: Record<
  CalendarEventCategory,
  { label: string; chipClass: string; hex: string }
> = {
  libur: {
    label: 'Hari Libur',
    chipClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900',
    hex: '#DC2626',
  },
  kegiatan_sekolah: {
    label: 'Kegiatan Sekolah',
    chipClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900',
    hex: '#0284C7',
  },
  asesmen: {
    label: 'Asesmen',
    chipClass: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900',
    hex: '#7C3AED',
  },
  ujian: {
    label: 'Ujian / SAS',
    chipClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
    hex: '#D97706',
  },
  kegiatan_khusus: {
    label: 'Kegiatan Khusus',
    chipClass: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-900',
    hex: '#0D9488',
  },
  pribadi: {
    label: 'Agenda Pribadi',
    chipClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
    hex: '#059669',
  },
};

export const INDO_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const INDO_DAYS = [
  { id: 1, label: 'Senin', short: 'Sen' },
  { id: 2, label: 'Selasa', short: 'Sel' },
  { id: 3, label: 'Rabu', short: 'Rab' },
  { id: 4, label: 'Kamis', short: 'Kam' },
  { id: 5, label: 'Jumat', short: 'Jum' },
  { id: 6, label: 'Sabtu', short: 'Sab' },
  { id: 7, label: 'Minggu', short: 'Min' },
];

export function formatMonthKeyIndo(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  return `${INDO_MONTHS[m - 1]} ${y}`;
}

export function getIsoWeekday(date: Date): number {
  const d = date.getDay();
  return d === 0 ? 7 : d; // 1=Mon .. 7=Sun
}

export function parseYmdUtc(ymd: string): Date | null {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toYmdUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isDateInEvent(ymd: string, ev: Pick<CalendarEvent, 'startDate' | 'endDate'>): boolean {
  return ymd >= ev.startDate && ymd <= (ev.endDate || ev.startDate);
}

export type EffectiveWeekCalcMode = 'week_based' | 'day_based';

export interface EffectiveWeekIneffectiveItem {
  label: string;
  weekCount: number;
  monthWeekDetails: string;
}

export interface EffectiveWeekShortHolidayNote {
  monthKey: string;
  monthLabel: string;
  weekIndex: number;
  weekLabel: string;
  blockedDays: number;
  eventTitles: string[];
}

export interface EffectiveWeekMonthRow {
  monthKey: string;
  monthLabel: string;
  calendarDaysInRange: number;
  calendarWeeks: number; // exact integer week count in week_based mode
  totalSchoolDays: number;
  holidayDays: number;
  effectiveDays: number;
  autoIneffectiveWeeks: number;
  autoEffectiveWeeks: number;
  ineffectiveWeeks: number;
  effectiveWeeks: number;
  isManualOverride: boolean;
  jp: number;
  meetings: number;
  impactedEvents: string[];
  shortHolidayEvents: string[];
  autoExplanation: string;
  note: string;
}

export interface EffectiveWeekCalculationResult {
  rows: EffectiveWeekMonthRow[];
  calculationMode: EffectiveWeekCalcMode;
  totalCalendarWeeks: number;
  totalIneffectiveWeeks: number;
  totalEffectiveWeeks: number;
  totalEffectiveDays: number;
  totalJp: number;
  expectedTotalJp: number;
  totalMeetings: number;
  holidayCountInRange: number;
  assessmentEventCount: number;
  ineffectiveBreakdown: EffectiveWeekIneffectiveItem[];
  totalBreakdownWeeks: number;
  shortHolidayNotes: EffectiveWeekShortHolidayNote[];
  validationNotes: string[];
  assumptions: string[];
  isExactReconciled: boolean;
}

const NON_KBM_BLOCK_PATTERN =
  /libur\s*(semester|akhir|awal|kenaikan|panjang|sekolah)|jeda\s*(semester|tengah)|mpls|matsama|asesmen\s*sumatif|sumatif\s*(tengah|akhir)|\b(sts|sas|pts|pas|ats|aas|us|usk|uan|anbk)\b|ujian\s*sekolah|penilaian\s*(tengah|akhir)|class\s*meeting|pembagian\s*rapor|\brapor\b/i;

function isEventBlockingForRpe(ev: CalendarEvent): boolean {
  if (ev.affectsEffectiveWeek) return true;
  if (ev.category === 'libur' || ev.category === 'ujian') return true;
  if (
    ev.detailCategory === 'libur_nasional' ||
    ev.detailCategory === 'libur_keagamaan' ||
    ev.detailCategory === 'libur_daerah' ||
    ev.detailCategory === 'libur_sekolah' ||
    ev.detailCategory === 'pembagian_rapor' ||
    ev.detailCategory === 'ujian'
  ) {
    return true;
  }
  return false;
}

function isBlockAgendaEvent(ev: CalendarEvent): boolean {
  if (ev.category === 'ujian') return true;
  if (ev.detailCategory === 'libur_sekolah' || ev.detailCategory === 'pembagian_rapor' || ev.detailCategory === 'ujian') {
    return true;
  }
  const text = `${ev.title || ''} ${ev.description || ''}`;
  return NON_KBM_BLOCK_PATTERN.test(text);
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * Generates clean, print-ready Indonesian Kurikulum Merdeka RPE Markdown
 * matching all 5 required sections.
 */
export function buildEffectiveWeeksMarkdown(params: {
  schoolName: string;
  subject: string;
  gradeLevel?: string;
  phase?: string;
  academicYear: string;
  semester: Semester;
  jpPerWeek: number;
  calc: EffectiveWeekCalculationResult;
  notes?: string;
}): string {
  const { calc } = params;
  const kelasFase = [params.gradeLevel, params.phase ? `Fase ${params.phase}` : '']
    .filter(Boolean)
    .join(' / ') || '-';

  const lines: string[] = [
    `# RINCIAN PEKAN EFEKTIF (RPE) / MINGGU EFEKTIF`,
    ``,
    `## 1. Identitas Administrasi`,
    `- **Satuan Pendidikan:** ${params.schoolName || '-'}`,
    `- **Mata Pelajaran:** ${params.subject || '-'}`,
    `- **Kelas / Fase:** ${kelasFase}`,
    `- **Tahun Ajaran:** ${params.academicYear}`,
    `- **Semester:** ${params.semester}`,
    `- **Alokasi JP / Minggu:** ${params.jpPerWeek} JP`,
    `- **Metode Hitung:** ${calc.calculationMode === 'week_based' ? 'Standar Pekan Efektif (RPE)' : 'Berbasis Hari Efektif'}`,
    ``,
    `## 2. Tabel A: Perhitungan Alokasi Waktu per Bulan`,
    `| No | Bulan | Jumlah Minggu | Minggu Efektif | Minggu Tidak Efektif | Keterangan Agenda Non-KBM |`,
    `| :-: | :-- | :-: | :-: | :-: | :-- |`,
    ...calc.rows.map(
      (r, i) =>
        `| ${i + 1} | ${r.monthLabel} | ${r.calendarWeeks} | ${r.effectiveWeeks} | ${r.ineffectiveWeeks} | ${(r.note || '-').replace(/\|/g, '/')} |`,
    ),
    `| | **Total** | **${calc.totalCalendarWeeks}** | **${calc.totalEffectiveWeeks}** | **${calc.totalIneffectiveWeeks}** | |`,
    ``,
    `## 3. Tabel B: Rincian Minggu Tidak Efektif`,
    `| No | Jenis Kegiatan/Agenda | Jumlah Minggu | Keterangan Bulan/Minggu ke- |`,
    `| :-: | :-- | :-: | :-- |`,
    ...(calc.ineffectiveBreakdown.length > 0
      ? calc.ineffectiveBreakdown.map(
          (item, i) =>
            `| ${i + 1} | ${item.label.replace(/\|/g, '/')} | ${item.weekCount} | ${item.monthWeekDetails.replace(/\|/g, '/')} |`,
        )
      : [`| 1 | Tidak ada agenda minggu tidak efektif | 0 | - |`]),
    `| | **Total** | **${calc.totalBreakdownWeeks}** | |`,
    ``,
    `## 4. Ringkasan Perhitungan Jam Pelajaran (JP)`,
    `- **Minggu Efektif** = Total Minggu − Total Minggu Tidak Efektif = ${calc.totalCalendarWeeks} − ${calc.totalIneffectiveWeeks} = **${calc.totalEffectiveWeeks} minggu**`,
    `- **Total JP Efektif** = Minggu Efektif × Alokasi JP per Minggu = ${calc.totalEffectiveWeeks} × ${params.jpPerWeek} JP = **${calc.expectedTotalJp} JP**`,
    ``,
    `## 5. Validasi / Catatan Penyusunan`,
    ...calc.validationNotes.map((n) => `- ${n}`),
    ...calc.assumptions.map((a) => `- *Asumsi:* ${a}`),
    ...(params.notes?.trim() ? [`- **Catatan Guru:** ${params.notes.trim()}`] : []),
  ];

  return lines.join('\n');
}

/**
 * Calculates Rincian Pekan Efektif (RPE) / Minggu Efektif per Kurikulum Merdeka rules:
 * - Ganjil: Juli–Desember, Genap: Januari–Juni (Gregorian calendar).
 * - Each Monday–Sunday week is assigned to the SINGLE month containing its Thursday
 *   (ISO 8601 majority-day rule) so no week is ever double-counted across months.
 * - In `week_based` mode (default):
 *   - Weeks containing block non-KBM agendas (libur semester, MPLS, STS/ATS, SAS/AAS,
 *     jeda semester, class meeting, pembagian rapor, ujian sekolah) OR >= 60% blocked days
 *     count as 1 full Minggu Tidak Efektif.
 *   - Weeks with only 1–2 short holiday/cuti bersama days REMAIN Minggu Efektif and are
 *     logged as special notes for Promes adjustment.
 * - Strict formulas:
 *   - Minggu Efektif = Total Minggu − Total Minggu Tidak Efektif
 *   - Total JP Efektif = Minggu Efektif × JP per Minggu
 * - `day_based` mode counts exact proportional days blocked when explicitly requested.
 */
export function calculateEffectiveWeeksFromCalendar(
  calendar: Pick<SchoolCalendar, 'startDate' | 'endDate' | 'schoolDays' | 'events'> | null,
  overrides: EffectiveWeekMonthOverride[],
  jpPerWeek: number,
  meetingsPerWeek: number,
  customSchoolDays?: number[],
  options?: {
    calculationMode?: EffectiveWeekCalcMode;
    semester?: Semester;
    academicYear?: string;
  },
): EffectiveWeekCalculationResult {
  const calculationMode: EffectiveWeekCalcMode = options?.calculationMode || 'week_based';
  const emptyResult: EffectiveWeekCalculationResult = {
    rows: [],
    calculationMode,
    totalCalendarWeeks: 0,
    totalIneffectiveWeeks: 0,
    totalEffectiveWeeks: 0,
    totalEffectiveDays: 0,
    totalJp: 0,
    expectedTotalJp: 0,
    totalMeetings: 0,
    holidayCountInRange: 0,
    assessmentEventCount: 0,
    ineffectiveBreakdown: [],
    totalBreakdownWeeks: 0,
    shortHolidayNotes: [],
    validationNotes: [
      'Belum ada data Kalender Pendidikan (Kaldik) untuk semester ini. Tambahkan atau terbitkan Kaldik terlebih dahulu agar perhitungan akurat.',
    ],
    assumptions: [],
    isExactReconciled: true,
  };

  if (!calendar) return emptyResult;

  const rawStart = parseYmdUtc(calendar.startDate);
  const rawEnd = parseYmdUtc(calendar.endDate);
  if (!rawStart || !rawEnd || rawEnd < rawStart) return emptyResult;

  // Determine exact full semester Gregorian month list (Ganjil: Jul–Des, Genap: Jan–Jun)
  const startMonthNum = rawStart.getUTCMonth() + 1;
  const startYearNum = rawStart.getUTCFullYear();
  const inferredSemester: Semester =
    options?.semester || (startMonthNum >= 7 ? 'Ganjil' : 'Genap');

  let semesterStart: Date;
  let semesterEnd: Date;
  const spanMonths =
    (rawEnd.getUTCFullYear() - rawStart.getUTCFullYear()) * 12 +
    (rawEnd.getUTCMonth() - rawStart.getUTCMonth()) +
    1;

  if (spanMonths <= 7 && inferredSemester === 'Ganjil' && startMonthNum >= 6 && startMonthNum <= 12) {
    semesterStart = new Date(Date.UTC(startYearNum, 6, 1)); // 1 Juli
    semesterEnd = new Date(Date.UTC(startYearNum, 11, 31)); // 31 Desember
  } else if (spanMonths <= 7 && inferredSemester === 'Genap' && startMonthNum >= 1 && startMonthNum <= 6) {
    semesterStart = new Date(Date.UTC(startYearNum, 0, 1)); // 1 Januari
    semesterEnd = new Date(Date.UTC(startYearNum, 5, 30)); // 30 Juni
  } else {
    semesterStart = new Date(Date.UTC(rawStart.getUTCFullYear(), rawStart.getUTCMonth(), 1));
    semesterEnd = new Date(Date.UTC(rawEnd.getUTCFullYear(), rawEnd.getUTCMonth() + 1, 0));
  }

  const schoolDaySet = new Set(
    customSchoolDays && customSchoolDays.length > 0
      ? customSchoolDays
      : calendar.schoolDays.length > 0
        ? calendar.schoolDays
        : [1, 2, 3, 4, 5],
  );
  const activeDaysPerWeek = Math.max(1, schoolDaySet.size);
  const overrideMap = new Map(overrides.map((o) => [o.monthKey, o]));
  const blockingEvents = (calendar.events || []).filter(isEventBlockingForRpe);

  // Build ordered month keys covering the semester
  const monthKeys: string[] = [];
  const mc = new Date(semesterStart.getTime());
  while (mc <= semesterEnd) {
    const mk = toYmdUtc(mc).slice(0, 7);
    if (!monthKeys.includes(mk)) monthKeys.push(mk);
    mc.setUTCMonth(mc.getUTCMonth() + 1);
  }
  const monthKeySet = new Set(monthKeys);

  interface WeekEntry {
    weekKey: string; // Monday YMD
    ownerMonthKey: string; // Month containing Thursday (ISO 8601)
    weekIndexInMonth: number;
    schoolDays: number;
    blockedDays: number;
    blockedEvents: CalendarEvent[];
    eventTitles: Set<string>;
    hasBlockAgenda: boolean;
    isIneffective: boolean;
    primaryAgenda: string;
  }

  interface MonthBucket {
    monthKey: string;
    calendarDays: number;
    schoolDays: number;
    blockedDays: number;
    weeks: WeekEntry[];
    impactedEvents: Set<string>;
    shortHolidayEvents: Set<string>;
  }

  const buckets = new Map<string, MonthBucket>();
  monthKeys.forEach((mk) =>
    buckets.set(mk, {
      monthKey: mk,
      calendarDays: 0,
      schoolDays: 0,
      blockedDays: 0,
      weeks: [],
      impactedEvents: new Set(),
      shortHolidayEvents: new Set(),
    }),
  );

  // Enumerate every Monday–Sunday week whose Thursday falls inside the semester months
  const firstMonday = new Date(semesterStart.getTime());
  const firstWd = getIsoWeekday(firstMonday);
  firstMonday.setUTCDate(firstMonday.getUTCDate() - (firstWd - 1));

  const endPlusPad = new Date(semesterEnd.getTime());
  endPlusPad.setUTCDate(endPlusPad.getUTCDate() + 6);

  const weekCursor = new Date(firstMonday.getTime());
  while (weekCursor <= endPlusPad) {
    const thursday = new Date(weekCursor.getTime());
    thursday.setUTCDate(thursday.getUTCDate() + 3);
    const ownerMonthKey = toYmdUtc(thursday).slice(0, 7);

    if (monthKeySet.has(ownerMonthKey)) {
      const bucket = buckets.get(ownerMonthKey)!;
      const entry: WeekEntry = {
        weekKey: toYmdUtc(weekCursor),
        ownerMonthKey,
        weekIndexInMonth: bucket.weeks.length + 1,
        schoolDays: 0,
        blockedDays: 0,
        blockedEvents: [],
        eventTitles: new Set(),
        hasBlockAgenda: false,
        isIneffective: false,
        primaryAgenda: '',
      };

      const seenEventIds = new Set<string>();
      for (let d = 0; d < 7; d++) {
        const dayDate = new Date(weekCursor.getTime());
        dayDate.setUTCDate(dayDate.getUTCDate() + d);
        const ymd = toYmdUtc(dayDate);
        const wd = getIsoWeekday(dayDate);

        if (schoolDaySet.has(wd)) {
          entry.schoolDays += 1;
          const matched = blockingEvents.filter((ev) => isDateInEvent(ymd, ev));
          if (matched.length > 0) {
            entry.blockedDays += 1;
            matched.forEach((ev) => {
              entry.eventTitles.add(ev.title);
              if (!seenEventIds.has(ev.id)) {
                seenEventIds.add(ev.id);
                entry.blockedEvents.push(ev);
              }
              if (isBlockAgendaEvent(ev)) {
                entry.hasBlockAgenda = true;
              }
            });
          }
        }
      }

      // Apply Kurikulum Merdeka rules (Rule 2 vs Rule 3)
      const dayThreshold = Math.min(3, Math.ceil(activeDaysPerWeek * 0.6));
      if (entry.hasBlockAgenda || entry.blockedDays >= dayThreshold) {
        entry.isIneffective = true;
        // Pick the most descriptive block event as primary agenda label
        const preferred =
          entry.blockedEvents.find((ev) => isBlockAgendaEvent(ev)) ||
          entry.blockedEvents[0];
        entry.primaryAgenda = (preferred?.title || 'Agenda Non-KBM').trim();
      }

      bucket.weeks.push(entry);
    }

    weekCursor.setUTCDate(weekCursor.getUTCDate() + 7);
  }

  // Also count exact calendar days & school days per month within the semester range
  const dayCursor = new Date(semesterStart.getTime());
  while (dayCursor <= semesterEnd) {
    const ymd = toYmdUtc(dayCursor);
    const mk = ymd.slice(0, 7);
    const bucket = buckets.get(mk);
    if (bucket) {
      bucket.calendarDays += 1;
      const wd = getIsoWeekday(dayCursor);
      if (schoolDaySet.has(wd)) {
        bucket.schoolDays += 1;
        const matched = blockingEvents.filter((ev) => isDateInEvent(ymd, ev));
        if (matched.length > 0) {
          bucket.blockedDays += 1;
        }
      }
    }
    dayCursor.setUTCDate(dayCursor.getUTCDate() + 1);
  }

  const rows: EffectiveWeekMonthRow[] = [];
  const shortHolidayNotes: EffectiveWeekShortHolidayNote[] = [];
  const agendaGroups = new Map<string, { weekCount: number; monthWeekMap: Map<string, number[]> }>();

  const addToBreakdown = (agendaLabel: string, monthLabel: string, weekIndex: number, count: number) => {
    if (count <= 0) return;
    const key = agendaLabel.trim() || 'Agenda Non-KBM';
    let grp = agendaGroups.get(key);
    if (!grp) {
      grp = { weekCount: 0, monthWeekMap: new Map() };
      agendaGroups.set(key, grp);
    }
    grp.weekCount = round1(grp.weekCount + count);
    if (weekIndex > 0) {
      const list = grp.monthWeekMap.get(monthLabel) || [];
      if (!list.includes(weekIndex)) list.push(weekIndex);
      grp.monthWeekMap.set(monthLabel, list);
    } else {
      if (!grp.monthWeekMap.has(monthLabel)) grp.monthWeekMap.set(monthLabel, []);
    }
  };

  let manualAdjustmentTotal = 0;
  const manualAdjustmentMonths: string[] = [];
  let hasManualMismatch = false;

  for (const mk of monthKeys) {
    const bucket = buckets.get(mk)!;
    const monthLabel = formatMonthKeyIndo(mk);
    const effectiveDays = Math.max(0, bucket.schoolDays - bucket.blockedDays);
    const calendarWeeks = bucket.weeks.length; // exact integer weeks assigned to this month

    let autoIneff = 0;
    bucket.weeks.forEach((w) => {
      if (calculationMode === 'week_based') {
        if (w.isIneffective) {
          autoIneff += 1;
          w.eventTitles.forEach((t) => bucket.impactedEvents.add(t));
          addToBreakdown(w.primaryAgenda, monthLabel, w.weekIndexInMonth, 1);
        } else if (w.blockedDays > 0) {
          const titles = Array.from(w.eventTitles);
          titles.forEach((t) => bucket.shortHolidayEvents.add(t));
          shortHolidayNotes.push({
            monthKey: mk,
            monthLabel,
            weekIndex: w.weekIndexInMonth,
            weekLabel: `Minggu ke-${w.weekIndexInMonth}`,
            blockedDays: w.blockedDays,
            eventTitles: titles,
          });
        }
      } else {
        // day_based: exact proportional deduction
        if (w.blockedDays > 0) {
          const frac = w.isIneffective && w.blockedDays >= Math.ceil(activeDaysPerWeek * 0.6)
            ? 1
            : round1(w.blockedDays / activeDaysPerWeek);
          autoIneff = round1(autoIneff + frac);
          const titles = Array.from(w.eventTitles);
          titles.forEach((t) => bucket.impactedEvents.add(t));
          const lbl = w.primaryAgenda || titles[0] || 'Libur Nasional / Non-KBM';
          addToBreakdown(lbl, monthLabel, w.weekIndexInMonth, frac);
          if (!w.isIneffective) {
            shortHolidayNotes.push({
              monthKey: mk,
              monthLabel,
              weekIndex: w.weekIndexInMonth,
              weekLabel: `Minggu ke-${w.weekIndexInMonth}`,
              blockedDays: w.blockedDays,
              eventTitles: titles,
            });
          }
        }
      }
    });

    const autoIneffectiveWeeks = Math.min(calendarWeeks, round1(autoIneff));
    const autoEffectiveWeeks = Math.max(0, round1(calendarWeeks - autoIneffectiveWeeks));

    const ov = overrideMap.get(mk);
    const hasManualIneff =
      ov?.manualIneffectiveWeeks !== null &&
      ov?.manualIneffectiveWeeks !== undefined &&
      Number.isFinite(ov.manualIneffectiveWeeks);
    const hasManualEff =
      ov?.manualEffectiveWeeks !== null &&
      ov?.manualEffectiveWeeks !== undefined &&
      Number.isFinite(ov.manualEffectiveWeeks);

    let ineffectiveWeeks = autoIneffectiveWeeks;
    let effectiveWeeks = autoEffectiveWeeks;

    if (hasManualIneff && hasManualEff) {
      ineffectiveWeeks = Math.max(0, Number(ov!.manualIneffectiveWeeks));
      effectiveWeeks = Math.max(0, Number(ov!.manualEffectiveWeeks));
      if (Math.abs(effectiveWeeks + ineffectiveWeeks - calendarWeeks) > 0.05) {
        hasManualMismatch = true;
      }
    } else if (hasManualIneff) {
      ineffectiveWeeks = Math.max(0, Math.min(calendarWeeks, Number(ov!.manualIneffectiveWeeks)));
      effectiveWeeks = Math.max(0, round1(calendarWeeks - ineffectiveWeeks));
    } else if (hasManualEff) {
      effectiveWeeks = Math.max(0, Math.min(calendarWeeks, Number(ov!.manualEffectiveWeeks)));
      ineffectiveWeeks = Math.max(0, round1(calendarWeeks - effectiveWeeks));
    }

    if (Math.abs(ineffectiveWeeks - autoIneffectiveWeeks) > 0.001) {
      const delta = round1(ineffectiveWeeks - autoIneffectiveWeeks);
      manualAdjustmentTotal = round1(manualAdjustmentTotal + delta);
      manualAdjustmentMonths.push(`${monthLabel} (${delta > 0 ? `+${delta}` : delta} mg)`);
    }

    const impactedList = Array.from(bucket.impactedEvents);
    const shortList = Array.from(bucket.shortHolidayEvents);

    const autoNoteParts: string[] = [];
    if (impactedList.length > 0) autoNoteParts.push(impactedList.join('; '));
    if (shortList.length > 0) autoNoteParts.push(`Catatan libur singkat: ${shortList.join(', ')}`);
    const defaultNote =
      autoNoteParts.length > 0 ? autoNoteParts.join(' · ') : 'KBM efektif penuh';

    const autoExplanation =
      calculationMode === 'week_based'
        ? `${calendarWeeks} minggu kalender (aturan mayoritas hari ISO 8601). Minggu berisi agenda blok non-KBM (libur semester/MPLS/STS/SAS/class meeting/rapor/ujian) atau ≥${Math.min(3, Math.ceil(activeDaysPerWeek * 0.6))} hari non-KBM dihitung Minggu Tidak Efektif. Libur singkat 1–2 hari tetap efektif & dicatat.`
        : `${bucket.schoolDays} hari belajar terjadwal (${activeDaysPerWeek} hari/minggu), ${bucket.blockedDays} hari terhalang → ${effectiveDays} hari efektif.`;

    rows.push({
      monthKey: mk,
      monthLabel,
      calendarDaysInRange: bucket.calendarDays,
      calendarWeeks,
      totalSchoolDays: bucket.schoolDays,
      holidayDays: bucket.blockedDays,
      effectiveDays,
      autoIneffectiveWeeks,
      autoEffectiveWeeks,
      ineffectiveWeeks,
      effectiveWeeks,
      isManualOverride: hasManualIneff || hasManualEff,
      jp: Math.round(effectiveWeeks * Math.max(0, jpPerWeek)),
      meetings: Math.round(effectiveWeeks * Math.max(0, meetingsPerWeek)),
      impactedEvents: impactedList,
      shortHolidayEvents: shortList,
      autoExplanation,
      note: ov?.note !== undefined && ov.note !== '' ? ov.note : defaultNote,
    });
  }

  // Reconcile Tabel B breakdown strictly to totalIneffectiveWeeks
  const totalCalendarWeeks = round1(rows.reduce((s, r) => s + r.calendarWeeks, 0));
  const totalIneffectiveWeeks = round1(rows.reduce((s, r) => s + r.ineffectiveWeeks, 0));
  const totalEffectiveWeeks = round1(rows.reduce((s, r) => s + r.effectiveWeeks, 0));
  const totalEffectiveDays = rows.reduce((s, r) => s + r.effectiveDays, 0);
  const expectedTotalJp = Math.round(totalEffectiveWeeks * Math.max(0, jpPerWeek));
  const totalJp = expectedTotalJp;
  const totalMeetings = Math.round(totalEffectiveWeeks * Math.max(0, meetingsPerWeek));

  const ineffectiveBreakdown: EffectiveWeekIneffectiveItem[] = Array.from(
    agendaGroups.entries(),
  ).map(([label, grp]) => {
    const details = Array.from(grp.monthWeekMap.entries())
      .map(([mLabel, idxs]) =>
        idxs.length > 0
          ? `${mLabel} (Minggu ke-${idxs.sort((a, b) => a - b).join(', ke-')})`
          : mLabel,
      )
      .join('; ');
    return {
      label,
      weekCount: grp.weekCount,
      monthWeekDetails: details,
    };
  });

  if (Math.abs(manualAdjustmentTotal) > 0.001) {
    ineffectiveBreakdown.push({
      label: 'Penyesuaian Manual Guru',
      weekCount: manualAdjustmentTotal,
      monthWeekDetails: manualAdjustmentMonths.join('; '),
    });
  }

  const totalBreakdownWeeks = round1(
    ineffectiveBreakdown.reduce((s, item) => s + item.weekCount, 0),
  );

  const holidayCountInRange = (calendar.events || []).filter(
    (e) =>
      e.category === 'libur' &&
      e.endDate >= toYmdUtc(semesterStart) &&
      e.startDate <= toYmdUtc(semesterEnd),
  ).length;
  const assessmentEventCount = (calendar.events || []).filter(
    (e) =>
      (e.category === 'asesmen' || e.category === 'ujian') &&
      e.endDate >= toYmdUtc(semesterStart) &&
      e.startDate <= toYmdUtc(semesterEnd),
  ).length;

  const isWeekDiffExact =
    Math.abs(totalCalendarWeeks - totalIneffectiveWeeks - totalEffectiveWeeks) < 0.05;
  const isBreakdownExact = Math.abs(totalBreakdownWeeks - totalIneffectiveWeeks) < 0.05;
  const isExactReconciled = isWeekDiffExact && isBreakdownExact && !hasManualMismatch;

  const validationNotes: string[] = [];
  if (shortHolidayNotes.length > 0) {
    const summaryList = shortHolidayNotes
      .map(
        (n) =>
          `${n.monthLabel} ${n.weekLabel} (terpotong ${n.blockedDays} hari: ${n.eventTitles.join(', ')})`,
      )
      .join('; ');
    validationNotes.push(
      calculationMode === 'week_based'
        ? `Minggu terpotong libur singkat 1–2 hari (TETAP dihitung Minggu Efektif, mohon sesuaikan saat menyusun Promes): ${summaryList}.`
        : `Minggu terpotong libur singkat 1–2 hari (sudah dipotong proporsional dalam mode berbasis hari): ${summaryList}.`,
    );
  } else {
    validationNotes.push('Tidak ditemukan minggu yang terpotong libur singkat 1–2 hari pada kalender semester ini.');
  }

  if (isExactReconciled) {
    validationNotes.push(
      `Validasi Penjumlahan 100% Akurat: ${totalCalendarWeeks} − ${totalIneffectiveWeeks} = ${totalEffectiveWeeks} minggu efektif; Total JP = ${totalEffectiveWeeks} × ${jpPerWeek} JP = ${expectedTotalJp} JP; Total Tabel B = ${totalBreakdownWeeks} minggu.`,
    );
  } else {
    validationNotes.push(
      `Perhatian Rekonsiliasi: Periksa kembali koreksi manual bulanan agar Total Minggu (${totalCalendarWeeks}) − Minggu Tidak Efektif (${totalIneffectiveWeeks}) = Minggu Efektif (${totalEffectiveWeeks}) dan cocok dengan Tabel B (${totalBreakdownWeeks}).`,
    );
  }

  const assumptions: string[] = [];
  if (jpPerWeek <= 0) {
    assumptions.push(
      'Alokasi JP/Minggu belum diisi (0 JP). Isi kolom JP/Minggu sesuai struktur kurikulum agar Total JP Efektif terhitung tepat.',
    );
  }
  if ((calendar.events || []).length === 0) {
    assumptions.push(
      'Kalender Pendidikan belum memiliki agenda/libur tercatat. Seluruh minggu diasumsikan efektif sampai agenda sekolah ditambahkan.',
    );
  } else if (assessmentEventCount === 0) {
    assumptions.push(
      'Jadwal asesmen (STS/SAS/Ujian) belum terdeteksi pada Kaldik semester ini. Tambahkan di Kalender Pendidikan atau sesuaikan manual bila diperlukan.',
    );
  }
  if (rawStart > semesterStart || rawEnd < semesterEnd) {
    assumptions.push(
      `Rentang Kaldik (${formatDateIndo(calendar.startDate)} – ${formatDateIndo(calendar.endDate)}) lebih sempit dari rentang penuh kalender masehi (${formatDateIndo(toYmdUtc(semesterStart))} – ${formatDateIndo(toYmdUtc(semesterEnd))}); jumlah minggu tetap dihitung penuh per bulan sesuai kalender masehi.`,
    );
  }

  return {
    rows,
    calculationMode,
    totalCalendarWeeks,
    totalIneffectiveWeeks,
    totalEffectiveWeeks,
    totalEffectiveDays,
    totalJp,
    expectedTotalJp,
    totalMeetings,
    holidayCountInRange,
    assessmentEventCount,
    ineffectiveBreakdown,
    totalBreakdownWeeks,
    shortHolidayNotes,
    validationNotes,
    assumptions,
    isExactReconciled,
  };
}

export interface ScheduleConflict {
  id: string;
  slotAId: string;
  slotBId: string;
  dayOfWeek: number;
  type: 'class' | 'room' | 'teacher';
  message: string;
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '').split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
  return h * 60 + m;
}

export function splitScheduleTeachers(teacherName?: string): string[] {
  if (!teacherName) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  teacherName
    .split(/\s*\/\s*/)
    .map((t) => t.trim())
    .filter(Boolean)
    .forEach((name) => {
      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(name);
      }
    });
  return out;
}

export function detectScheduleConflicts(slots: ScheduleSlot[]): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];
  for (let i = 0; i < slots.length; i += 1) {
    for (let j = i + 1; j < slots.length; j += 1) {
      const a = slots[i];
      const b = slots[j];
      if (a.dayOfWeek !== b.dayOfWeek) continue;
      const aStart = timeToMinutes(a.startTime);
      const aEnd = timeToMinutes(a.endTime);
      const bStart = timeToMinutes(b.startTime);
      const bEnd = timeToMinutes(b.endTime);
      if (aStart < 0 || aEnd <= aStart || bStart < 0 || bEnd <= bStart) continue;
      const overlaps = aStart < bEnd && bStart < aEnd;
      if (!overlaps) continue;

      const dayLabel = INDO_DAYS.find((d) => d.id === a.dayOfWeek)?.label || `Hari ${a.dayOfWeek}`;

      if (a.className && b.className && a.className.trim().toLowerCase() === b.className.trim().toLowerCase()) {
        conflicts.push({
          id: `cls_${a.id}_${b.id}`,
          slotAId: a.id,
          slotBId: b.id,
          dayOfWeek: a.dayOfWeek,
          type: 'class',
          message: `Bentrok kelas ${a.className} pada ${dayLabel} (${a.startTime}–${a.endTime} & ${b.startTime}–${b.endTime}).`,
        });
      }
      if (a.room && b.room && a.room.trim() !== '' && a.room.trim().toLowerCase() === b.room.trim().toLowerCase()) {
        conflicts.push({
          id: `rm_${a.id}_${b.id}`,
          slotAId: a.id,
          slotBId: b.id,
          dayOfWeek: a.dayOfWeek,
          type: 'room',
          message: `Bentrok ruang ${a.room} pada ${dayLabel} (${a.startTime}–${a.endTime} & ${b.startTime}–${b.endTime}).`,
        });
      }
      if (a.teacherName && b.teacherName && a.teacherName.trim() !== '' && b.teacherName.trim() !== '') {
        const isTeamCombinedSameSubject =
          (a.teacherName.includes('/') || b.teacherName.includes('/')) &&
          a.subject.trim().toLowerCase() === b.subject.trim().toLowerCase();
        if (
          !isTeamCombinedSameSubject &&
          a.teacherName.trim().toLowerCase() === b.teacherName.trim().toLowerCase()
        ) {
          conflicts.push({
            id: `tch_${a.id}_${b.id}`,
            slotAId: a.id,
            slotBId: b.id,
            dayOfWeek: a.dayOfWeek,
            type: 'teacher',
            message: `Bentrok guru ${a.teacherName} pada ${dayLabel} (${a.startTime}–${a.endTime} & ${b.startTime}–${b.endTime}).`,
          });
        }
      }
    }
  }
  return conflicts;
}

export interface TpUsageReport {
  hasGrades: boolean;
  gradedStudentCount: number;
  atpCount: number;
  rppCount: number;
  journalCount: number;
}

export function checkTpUsage(
  tpIds: string[],
  grades: StudentGrade[],
  curriculumPlans: CurriculumPlan[],
  lessonPlans: LessonPlan[],
  journals: TeachingJournal[],
): TpUsageReport {
  const idSet = new Set(tpIds);
  let gradedStudentCount = 0;
  for (const g of grades) {
    const scores = g.tpScores || {};
    let touched = false;
    for (const id of idSet) {
      const entry = scores[id];
      if (!entry) continue;
      const anyForm = Object.values(entry.formative || {}).some(
        (v) => typeof v === 'number' && Number.isFinite(v),
      );
      const anySum = Object.values(entry.summative || {}).some(
        (v) => typeof v === 'number' && Number.isFinite(v),
      );
      if (anyForm || anySum) {
        touched = true;
        break;
      }
    }
    if (touched) gradedStudentCount += 1;
  }

  const atpCount = curriculumPlans.filter(
    (p) => p.planType === 'atp' && !p.isArchived && (p.tpIds || []).some((id) => idSet.has(id)),
  ).length;
  const rppCount = lessonPlans.filter(
    (r) => !r.isArchived && (r.tpIds || []).some((id) => idSet.has(id)),
  ).length;
  const journalCount = journals.filter((j) => (j.tpIds || []).some((id) => idSet.has(id))).length;

  return {
    hasGrades: gradedStudentCount > 0,
    gradedStudentCount,
    atpCount,
    rppCount,
    journalCount,
  };
}

export interface AtpDiagnosticItem {
  level: 'warning' | 'info' | 'ok';
  message: string;
}

export function checkAtpDiagnostics(
  atp: CurriculumPlan | null,
  allTps: LearningObjective[],
  totalEffectiveJp: number | null,
  activeCalendarVersion: number | null,
): AtpDiagnosticItem[] {
  const items: AtpDiagnosticItem[] = [];
  if (!atp) return items;

  const atpTpIds = atp.tpIds || [];
  const tpMap = new Map(allTps.map((t) => [t.id, t]));
  const unmappedTps = allTps.filter((t) => !atpTpIds.includes(t.id));
  if (unmappedTps.length > 0) {
    items.push({
      level: 'info',
      message: `${unmappedTps.length} TP belum masuk ke urutan ATP ini (${unmappedTps
        .slice(0, 3)
        .map((t) => t.code)
        .join(', ')}${unmappedTps.length > 3 ? '...' : ''}).`,
    });
  }

  const missingJp = atpTpIds
    .filter((id) => tpMap.has(id))
    .filter((id) => {
      const alloc = atp.tpAllocations?.[id]?.jp ?? tpMap.get(id)?.timeAllocation ?? 0;
      return alloc <= 0;
    });
  if (missingJp.length > 0) {
    items.push({
      level: 'warning',
      message: `${missingJp.length} TP di dalam ATP belum memiliki alokasi waktu (JP).`,
    });
  }

  const totalAllocatedJp = atpTpIds.reduce((sum, id) => {
    const alloc = atp.tpAllocations?.[id]?.jp ?? tpMap.get(id)?.timeAllocation ?? 0;
    return sum + (Number.isFinite(alloc) ? alloc : 0);
  }, 0);

  if (totalEffectiveJp !== null && totalEffectiveJp > 0 && totalAllocatedJp > totalEffectiveJp) {
    items.push({
      level: 'warning',
      message: `Total alokasi ATP (${totalAllocatedJp} JP) melebihi alokasi Minggu Efektif (${totalEffectiveJp} JP).`,
    });
  } else if (totalEffectiveJp !== null && totalEffectiveJp > 0 && atpTpIds.length > 0) {
    items.push({
      level: 'ok',
      message: `Alokasi waktu ATP (${totalAllocatedJp} JP dari ${totalEffectiveJp} JP efektif) seimbang.`,
    });
  }

  if (
    activeCalendarVersion !== null &&
    atp.calendarVersion !== undefined &&
    atp.calendarVersion < activeCalendarVersion
  ) {
    items.push({
      level: 'warning',
      message: `Kalender sekolah telah diperbarui ke versi ${activeCalendarVersion} (ATP dibuat pada versi ${atp.calendarVersion}). Periksa kembali distribusi bulan.`,
    });
  }

  return items;
}

export interface AdminModuleSummary {
  id: 'kalender' | 'minggu_efektif' | 'cp_tp_atp' | 'rpp' | 'jadwal';
  title: string;
  description: string;
  count: number;
  countLabel: string;
  status: AdminDocStatus;
}

export function computeAdminModuleSummaries(params: {
  activeCalendar: SchoolCalendar | null;
  effectiveWeeks: EffectiveWeekPlan[];
  cps: CurriculumPlan[];
  tps: LearningObjective[];
  atps: CurriculumPlan[];
  lessonPlans: LessonPlan[];
  schedules: TeachingSchedule[];
}): AdminModuleSummary[] {
  const { activeCalendar, effectiveWeeks, cps, tps, atps, lessonPlans, schedules } = params;
  const calVer = activeCalendar?.version ?? null;

  // 1. Kalender Pendidikan
  const calStatus: AdminDocStatus = !activeCalendar
    ? 'not_created'
    : activeCalendar.status === 'published'
      ? 'final'
      : 'draft';

  // 2. Rincian Minggu Efektif
  const latestRme = effectiveWeeks[0] || null;
  const rmeNeedsUpdate =
    latestRme !== null && calVer !== null && latestRme.calendarVersion < calVer;
  const rmeStatus: AdminDocStatus = !latestRme
    ? 'not_created'
    : rmeNeedsUpdate
      ? 'needs_update'
      : latestRme.status;

  // 3. CP, TP, ATP
  const activeAtps = atps.filter((a) => !a.isArchived);
  const atpNeedsUpdate = activeAtps.some(
    (a) => calVer !== null && a.calendarVersion !== undefined && a.calendarVersion < calVer,
  );
  const cpTpAtpCount = cps.filter((c) => !c.isArchived).length + tps.length + activeAtps.length;
  let cpTpAtpStatus: AdminDocStatus = 'not_created';
  if (cpTpAtpCount > 0) {
    if (atpNeedsUpdate) cpTpAtpStatus = 'needs_update';
    else if (activeAtps.some((a) => a.status === 'final') && cps.length > 0 && tps.length > 0) {
      cpTpAtpStatus = 'final';
    } else if (activeAtps.some((a) => a.status === 'review')) {
      cpTpAtpStatus = 'review';
    } else {
      cpTpAtpStatus = 'draft';
    }
  }

  // 4. RPP Modular
  const activeRpps = lessonPlans.filter((r) => !r.isArchived);
  const rppNeedsUpdate = activeRpps.some(
    (r) => r.status === 'needs_update' || (calVer !== null && r.calendarVersion !== undefined && r.calendarVersion < calVer),
  );
  let rppStatus: AdminDocStatus = 'not_created';
  if (activeRpps.length > 0) {
    if (rppNeedsUpdate) rppStatus = 'needs_update';
    else if (activeRpps.every((r) => r.status === 'final')) rppStatus = 'final';
    else if (activeRpps.some((r) => r.status === 'review')) rppStatus = 'review';
    else rppStatus = 'draft';
  }

  // 5. Jadwal Pelajaran
  let jadwalStatus: AdminDocStatus = 'not_created';
  if (schedules.length > 0) {
    if (schedules.some((s) => s.status === 'needs_update')) jadwalStatus = 'needs_update';
    else if (schedules.some((s) => s.status === 'final')) jadwalStatus = 'final';
    else if (schedules.some((s) => s.status === 'review')) jadwalStatus = 'review';
    else jadwalStatus = 'draft';
  }

  return [
    {
      id: 'kalender',
      title: 'Kalender Pendidikan',
      description: 'Kalender resmi bersama sekolah & agenda pribadi guru.',
      count: activeCalendar ? activeCalendar.events.length : 0,
      countLabel: activeCalendar ? `${activeCalendar.events.length} agenda · v${activeCalendar.version}` : 'Belum dibuat',
      status: calStatus,
    },
    {
      id: 'minggu_efektif',
      title: 'Rincian Minggu Efektif',
      description: 'Perhitungan otomatis hari/minggu efektif, JP, dan koreksi manual.',
      count: effectiveWeeks.length,
      countLabel: `${effectiveWeeks.length} dokumen`,
      status: rmeStatus,
    },
    {
      id: 'cp_tp_atp',
      title: 'CP, TP, dan ATP',
      description: 'Terhubung langsung dengan Bank TP Nilai, Jurnal & Nilai Rapot.',
      count: cpTpAtpCount,
      countLabel: `${cps.filter((c) => !c.isArchived).length} CP · ${tps.length} TP · ${activeAtps.length} ATP`,
      status: cpTpAtpStatus,
    },
    {
      id: 'rpp',
      title: 'RPP Modular',
      description: 'Modul ajar per pertemuan atau unit yang dapat digabung per semester.',
      count: activeRpps.length,
      countLabel: `${activeRpps.length} dokumen`,
      status: rppStatus,
    },
    {
      id: 'jadwal',
      title: 'Jadwal Pelajaran',
      description: 'Jadwal resmi sekolah & pribadi lengkap deteksi bentrok.',
      count: schedules.reduce((s, sch) => s + sch.slots.length, 0),
      countLabel: `${schedules.length} jadwal · ${schedules.reduce((s, sch) => s + sch.slots.length, 0)} jam`,
      status: jadwalStatus,
    },
  ];
}
